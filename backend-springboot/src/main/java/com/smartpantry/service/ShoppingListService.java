package com.smartpantry.service;

import com.smartpantry.dto.ShoppingDtos.*;
import com.smartpantry.entity.ShoppingList;
import com.smartpantry.entity.ShoppingListItem;
import com.smartpantry.entity.User;
import com.smartpantry.exception.ResourceNotFoundException;
import com.smartpantry.repository.PantryItemRepository;
import com.smartpantry.repository.ShoppingListItemRepository;
import com.smartpantry.repository.ShoppingListRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.util.List;

@Service
public class ShoppingListService {

    private final ShoppingListRepository listRepo;
    private final ShoppingListItemRepository itemRepo;
    private final PantryItemRepository pantryRepo;

    public ShoppingListService(
            ShoppingListRepository listRepo,
            ShoppingListItemRepository itemRepo,
            PantryItemRepository pantryRepo) {
        this.listRepo = listRepo;
        this.itemRepo = itemRepo;
        this.pantryRepo = pantryRepo;
    }

    @Transactional
    public ShoppingListResponse getActiveList(User user) {
        ShoppingList list = listRepo.findFirstByUserIdAndStatus(user.getId(), "ACTIVE")
                .orElseGet(() -> createDefault(user));
        return toResponse(user, list);
    }

    @Transactional
    public ShoppingListResponse createList(User user, CreateShoppingListRequest req) {
        ShoppingList list = new ShoppingList();
        list.setUser(user);
        list.setName(req.name().trim());
        list.setStatus("ACTIVE");
        return toResponse(user, listRepo.save(list));
    }

    @Transactional
    public ShoppingItemResponse addItem(User user, Long listId, AddShoppingItemRequest req) {
        ShoppingList list = listRepo.findByIdAndUserId(listId, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Shopping list not found."));
        boolean inPantry = pantryRepo.findByUserIdOrderByExpirationDateAsc(user.getId()).stream()
                .anyMatch(p -> p.getName().toLowerCase().contains(req.itemName().trim().toLowerCase()));

        ShoppingListItem item = new ShoppingListItem();
        item.setShoppingList(list);
        item.setUser(user);
        item.setItemName(req.itemName().trim());
        item.setCategory(req.category().trim());
        item.setQuantity(req.quantity());
        item.setUnit(req.unit().trim());
        item.setEstimatedPriceInr(req.estimatedPriceInr() != null ? req.estimatedPriceInr() : BigDecimal.ZERO);
        item.setAlreadyInPantry(inPantry);
        item.setSource(req.source() != null ? req.source() : "manual");
        item.setReason(req.reason());
        return toItemDto(itemRepo.save(item), inPantry);
    }

    @Transactional
    public ShoppingItemResponse updatePurchased(User user, Long itemId, boolean isPurchased) {
        ShoppingListItem item = itemRepo.findByIdAndUserId(itemId, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Shopping list item not found."));
        item.setPurchased(isPurchased);
        return toItemDto(itemRepo.save(item), item.isAlreadyInPantry());
    }

    private ShoppingList createDefault(User user) {
        ShoppingList list = new ShoppingList();
        list.setUser(user);
        list.setName("Weekly Indian Kitchen List");
        list.setStatus("ACTIVE");
        return listRepo.save(list);
    }

    private ShoppingListResponse toResponse(User user, ShoppingList list) {
        List<String> pantryNames = pantryRepo.findByUserIdOrderByExpirationDateAsc(user.getId()).stream()
                .map(p -> p.getName().toLowerCase()).toList();
        List<ShoppingItemResponse> items = itemRepo
                .findByShoppingListIdAndUserIdOrderByPurchasedAscIdDesc(list.getId(), user.getId()).stream()
                .map(i -> {
                    boolean inPantry = pantryNames.stream()
                            .anyMatch(pn -> pn.contains(i.getItemName().toLowerCase())
                                    || i.getItemName().toLowerCase().contains(pn));
                    return toItemDto(i, inPantry);
                }).toList();

        BigDecimal total = items.stream().map(ShoppingItemResponse::estimatedPriceInr)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        BigDecimal pending = items.stream().filter(i -> !i.isPurchased())
                .map(ShoppingItemResponse::estimatedPriceInr)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        return new ShoppingListResponse(list.getId(), list.getName(), list.getStatus(), total, pending, items);
    }

    private ShoppingItemResponse toItemDto(ShoppingListItem i, boolean inPantry) {
        return new ShoppingItemResponse(
                i.getId(), i.getItemName(), i.getCategory(), i.getQuantity(), i.getUnit(),
                i.getEstimatedPriceInr(), i.isPurchased(), inPantry, i.getSource(), i.getReason()
        );
    }
}
