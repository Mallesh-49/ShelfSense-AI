package com.smartpantry.service;

import com.smartpantry.dto.PantryItemDtos.*;
import com.smartpantry.entity.PantryItem;
import com.smartpantry.entity.User;
import com.smartpantry.exception.ResourceNotFoundException;
import com.smartpantry.mapper.PantryMapper;
import com.smartpantry.repository.PantryItemRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;

@Service
public class PantryItemService {

    private final PantryItemRepository repository;
    private final PantryMapper mapper;
    private final NotificationService notificationService;

    public PantryItemService(
            PantryItemRepository repository,
            PantryMapper mapper,
            NotificationService notificationService) {
        this.repository = repository;
        this.mapper = mapper;
        this.notificationService = notificationService;
    }

    public List<PantryItemResponse> listItems(User user, String search, String category, String status) {
        return repository.findByUserIdOrderByExpirationDateAsc(user.getId()).stream()
                .map(mapper::toResponse)
                .filter(i -> search == null || search.isBlank()
                        || i.name().toLowerCase().contains(search.toLowerCase())
                        || i.category().toLowerCase().contains(search.toLowerCase()))
                .filter(i -> category == null || category.isBlank() || category.equalsIgnoreCase("All")
                        || i.category().equalsIgnoreCase(category))
                .filter(i -> status == null || status.isBlank() || status.equalsIgnoreCase("all")
                        || i.status().equalsIgnoreCase(status))
                .sorted(Comparator.comparingLong(PantryItemResponse::daysRemaining))
                .toList();
    }

    public PantryItemResponse getById(User user, Long id) {
        PantryItem item = repository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Pantry item not found."));
        return mapper.toResponse(item);
    }

    @Transactional
    public PantryItemResponse create(User user, PantryItemRequest req) {
        PantryItem item = new PantryItem();
        item.setUser(user);
        apply(item, req);
        PantryItem saved = repository.save(item);
        notificationService.syncExpirationAlerts(user);
        return mapper.toResponse(saved);
    }

    @Transactional
    public PantryItemResponse update(User user, Long id, PantryItemRequest req) {
        PantryItem item = repository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Pantry item not found."));
        apply(item, req);
        PantryItem saved = repository.save(item);
        notificationService.syncExpirationAlerts(user);
        return mapper.toResponse(saved);
    }

    @Transactional
    public void delete(User user, Long id) {
        PantryItem item = repository.findByIdAndUserId(id, user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("Pantry item not found."));
        repository.delete(item);
    }

    public List<PantryItemResponse> getExpiring(User user) {
        LocalDate today = LocalDate.now();
        return repository.findByUserIdAndExpirationDateBetweenOrderByExpirationDateAsc(
                        user.getId(), today, today.plusDays(7))
                .stream().map(mapper::toResponse).toList();
    }

    public List<PantryItemResponse> getExpired(User user) {
        return repository.findByUserIdAndExpirationDateBeforeOrderByExpirationDateAsc(
                        user.getId(), LocalDate.now())
                .stream().map(mapper::toResponse).toList();
    }

    private void apply(PantryItem item, PantryItemRequest req) {
        item.setName(req.name().trim());
        item.setCategory(req.category().trim());
        item.setQuantity(req.quantity());
        item.setUnit(req.unit().trim());
        item.setPurchasePriceInr(req.purchasePriceInr());
        item.setPurchaseDate(req.purchaseDate());
        item.setExpirationDate(req.expirationDate());
        item.setStorageLocation(req.storageLocation().trim());
        item.setNotes(req.notes());
    }
}
