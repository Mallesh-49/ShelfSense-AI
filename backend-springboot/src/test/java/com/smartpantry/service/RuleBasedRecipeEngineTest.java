package com.smartpantry.service;

import com.smartpantry.ai.RuleBasedRecipeEngine;
import com.smartpantry.entity.PantryItem;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class RuleBasedRecipeEngineTest {

    private final RuleBasedRecipeEngine engine = new RuleBasedRecipeEngine();

    @Test
    void prioritizesExpiringSpinachAndTomatoes() {
        PantryItem spinach = item("Fresh Spinach", "Vegetables", LocalDate.now().plusDays(1));
        PantryItem potato = item("Potatoes", "Vegetables", LocalDate.now().plusDays(14));
        PantryItem tomato = item("Ripe Tomatoes", "Vegetables", LocalDate.now().plusDays(2));
        PantryItem onion = item("Red Onions", "Vegetables", LocalDate.now().plusDays(10));

        var results = engine.suggest(List.of(spinach, potato, tomato, onion), "North Indian", List.of(), 30);

        assertFalse(results.isEmpty());
        assertEquals("Aloo Palak (Spinach & Potato Curry)", results.get(0).title());
        assertTrue(results.get(0).expiringIngredientsUsed().contains("Fresh Spinach"));
    }

    private PantryItem item(String name, String category, LocalDate expiry) {
        PantryItem p = new PantryItem();
        p.setName(name);
        p.setCategory(category);
        p.setQuantity(BigDecimal.ONE);
        p.setUnit("kg");
        p.setPurchaseDate(LocalDate.now().minusDays(2));
        p.setExpirationDate(expiry);
        return p;
    }
}
