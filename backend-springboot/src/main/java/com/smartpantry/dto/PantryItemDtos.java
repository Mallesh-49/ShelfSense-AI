package com.smartpantry.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;

public class PantryItemDtos {

    public record PantryItemRequest(
            @NotBlank @Size(max = 140) String name,
            @NotBlank @Size(max = 60) String category,
            @NotNull @DecimalMin("0.01") BigDecimal quantity,
            @NotBlank @Size(max = 30) String unit,
            @NotNull @DecimalMin("0.00") BigDecimal purchasePriceInr,
            @NotNull LocalDate purchaseDate,
            @NotNull LocalDate expirationDate,
            @NotBlank @Size(max = 80) String storageLocation,
            @Size(max = 300) String notes
    ) {}

    public record PantryItemResponse(
            Long id,
            String name,
            String category,
            BigDecimal quantity,
            String unit,
            BigDecimal purchasePriceInr,
            LocalDate purchaseDate,
            LocalDate expirationDate,
            String storageLocation,
            String notes,
            long daysRemaining,
            String status
    ) {}
}
