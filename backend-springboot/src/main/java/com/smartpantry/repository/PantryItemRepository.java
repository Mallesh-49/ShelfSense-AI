package com.smartpantry.repository;

import com.smartpantry.entity.PantryItem;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface PantryItemRepository extends JpaRepository<PantryItem, Long> {
    List<PantryItem> findByUserIdOrderByExpirationDateAsc(Long userId);
    Page<PantryItem> findByUserId(Long userId, Pageable pageable);
    Optional<PantryItem> findByIdAndUserId(Long id, Long userId);
    List<PantryItem> findByUserIdAndExpirationDateBetweenOrderByExpirationDateAsc(
            Long userId, LocalDate start, LocalDate end);
    List<PantryItem> findByUserIdAndExpirationDateBeforeOrderByExpirationDateAsc(
            Long userId, LocalDate date);
}
