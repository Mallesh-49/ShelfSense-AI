package com.smartpantry.dto;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;

public class AuthDtos {

    public record RegisterRequest(
            @NotBlank @Email String email,
            @NotBlank @Size(min = 8, max = 100) String password,
            @NotBlank @Size(min = 2, max = 100) String displayName,
            String preferredCuisine,
            String dietaryPreference
    ) {}

    public record LoginRequest(
            @NotBlank @Email String email,
            @NotBlank String password
    ) {}

    public record AuthResponse(
            String token,
            UserProfileResponse profile
    ) {}

    public record UserProfileResponse(
            Long id,
            String email,
            String displayName,
            String role,
            String preferredCuisine,
            String dietaryPreference,
            Integer householdSize,
            BigDecimal monthlyBudgetInr,
            BigDecimal monthlyWasteGoalKg,
            boolean emailNotifications,
            Integer expiryAlertDays
    ) {}

    public record UpdateProfileRequest(
            @Size(min = 2, max = 100) String displayName,
            String preferredCuisine,
            String dietaryPreference,
            @Min(1) @Max(20) Integer householdSize,
            @DecimalMin("500.00") BigDecimal monthlyBudgetInr,
            @DecimalMin("0.10") BigDecimal monthlyWasteGoalKg,
            Boolean emailNotifications,
            @Min(1) @Max(14) Integer expiryAlertDays
    ) {}
}
