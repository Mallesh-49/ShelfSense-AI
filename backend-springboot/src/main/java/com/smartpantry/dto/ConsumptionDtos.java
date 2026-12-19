package com.smartpantry.dto;

import com.smartpantry.entity.RecordType;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;

public class ConsumptionDtos {

    public record ConsumptionRequest(
            Long pantryItemId,
            @NotBlank @Size(max = 140) String itemName,
            @NotBlank @Size(max = 60) String category,
            @NotNull RecordType recordType,
            @NotNull @DecimalMin("0.01") BigDecimal quantity,
            @NotBlank @Size(max = 30) String unit,
            @DecimalMin("0.00") BigDecimal estimatedValueInr,
            @Size(max = 140) String reason,
            @NotNull LocalDate recordDate,
            @Size(max = 300) String notes,
            boolean deductFromPantry
    ) {}

    public record ConsumptionResponse(
            Long id,
            Long pantryItemId,
            String itemName,
            String category,
            String recordType,
            BigDecimal quantity,
            String unit,
            BigDecimal weightKgEquivalent,
            BigDecimal estimatedValueInr,
            String reason,
            LocalDate recordDate,
            String notes
    ) {}

    public record ConsumptionSummaryResponse(
            BigDecimal totalPurchasedKg,
            BigDecimal totalConsumedKg,
            BigDecimal totalWastedKg,
            BigDecimal moneySavedInr,
            BigDecimal moneyWastedInr,
            BigDecimal wasteReductionPct
    ) {}
}
