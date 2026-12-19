package com.smartpantry.service;

import com.smartpantry.mapper.PantryMapper;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import static org.junit.jupiter.api.Assertions.assertEquals;

class PantryMapperTest {

    private final PantryMapper mapper = new PantryMapper();

    @Test
    void classifiesExpirationStatusesCorrectly() {
        assertEquals("expired", mapper.classifyStatus(-1));
        assertEquals("urgent", mapper.classifyStatus(0));
        assertEquals("urgent", mapper.classifyStatus(2));
        assertEquals("expiring_soon", mapper.classifyStatus(3));
        assertEquals("expiring_soon", mapper.classifyStatus(7));
        assertEquals("fresh", mapper.classifyStatus(8));
    }

    @Test
    void convertsUnitsToKgEquivalent() {
        assertEquals(new BigDecimal("1.500"), mapper.toKgEquivalent(new BigDecimal("1.5"), "kg"));
        assertEquals(new BigDecimal("0.250"), mapper.toKgEquivalent(new BigDecimal("250"), "grams"));
        assertEquals(new BigDecimal("1.000"), mapper.toKgEquivalent(new BigDecimal("1"), "litres"));
        assertEquals(new BigDecimal("0.250"), mapper.toKgEquivalent(new BigDecimal("1"), "bunches"));
    }
}
