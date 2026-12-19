package com.smartpantry.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.List;

public class ShoppingDtos {

    public record CreateShoppingListRequest(@NotBlank @Size(max = 140) String name) {}

    public record AddShoppingItemRequest(
            @NotBlank @Size(max = 140) String itemName,
            @NotBlank @Size(max = 60) String category,
            @NotNull @DecimalMin("0.01") BigDecimal quantity,
            @NotBlank @Size(max = 30) String unit,
            @DecimalMin("0.00") BigDecimal estimatedPriceInr,
            String source,
            String reason
    ) {}

    public record UpdateShoppingItemRequest(boolean isPurchased) {}

    public record ShoppingItemResponse(
            Long id,
            String itemName,
            String category,
            BigDecimal quantity,
            String unit,
            BigDecimal estimatedPriceInr,
            boolean isPurchased,
            boolean alreadyInPantry,
            String source,
            String reason
    ) {}

    public record ShoppingListResponse(
            Long id,
            String name,
            String status,
            BigDecimal totalEstimatedInr,
            BigDecimal pendingEstimatedInr,
            List<ShoppingItemResponse> items
    ) {}
}
