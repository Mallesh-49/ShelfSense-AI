package com.smartpantry.repository;

import com.smartpantry.entity.ShoppingListItem;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface ShoppingListItemRepository extends JpaRepository<ShoppingListItem, Long> {
    List<ShoppingListItem> findByShoppingListIdAndUserIdOrderByPurchasedAscIdDesc(Long listId, Long userId);
    Optional<ShoppingListItem> findByIdAndUserId(Long id, Long userId);
}
