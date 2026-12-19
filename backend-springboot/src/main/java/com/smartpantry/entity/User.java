package com.smartpantry.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;

@Entity
@Table(name = "users")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 160)
    private String email;

    @Column(name = "password_hash", nullable = false, length = 255)
    private String passwordHash;

    @Column(name = "display_name", nullable = false, length = 100)
    private String displayName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private Role role = Role.USER;

    @Column(name = "preferred_cuisine", nullable = false, length = 60)
    private String preferredCuisine = "South Indian";

    @Column(name = "dietary_preference", nullable = false, length = 60)
    private String dietaryPreference = "Vegetarian";

    @Column(name = "household_size", nullable = false)
    private Integer householdSize = 4;

    @Column(name = "monthly_budget_inr", nullable = false, precision = 10, scale = 2)
    private BigDecimal monthlyBudgetInr = new BigDecimal("12000.00");

    @Column(name = "monthly_waste_goal_kg", nullable = false, precision = 8, scale = 2)
    private BigDecimal monthlyWasteGoalKg = new BigDecimal("2.00");

    @Column(name = "email_notifications", nullable = false)
    private boolean emailNotifications = true;

    @Column(name = "expiry_alert_days", nullable = false)
    private Integer expiryAlertDays = 5;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    @PrePersist
    void onCreate() {
        this.createdAt = OffsetDateTime.now();
        this.updatedAt = OffsetDateTime.now();
    }

    @PreUpdate
    void onUpdate() {
        this.updatedAt = OffsetDateTime.now();
    }

    public Long getId() { return id; }
    public String getEmail() { return email; }
    public void setEmail(String email) { this.email = email; }
    public String getPasswordHash() { return passwordHash; }
    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }
    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }
    public Role getRole() { return role; }
    public void setRole(Role role) { this.role = role; }
    public String getPreferredCuisine() { return preferredCuisine; }
    public void setPreferredCuisine(String preferredCuisine) { this.preferredCuisine = preferredCuisine; }
    public String getDietaryPreference() { return dietaryPreference; }
    public void setDietaryPreference(String dietaryPreference) { this.dietaryPreference = dietaryPreference; }
    public Integer getHouseholdSize() { return householdSize; }
    public void setHouseholdSize(Integer householdSize) { this.householdSize = householdSize; }
    public BigDecimal getMonthlyBudgetInr() { return monthlyBudgetInr; }
    public void setMonthlyBudgetInr(BigDecimal monthlyBudgetInr) { this.monthlyBudgetInr = monthlyBudgetInr; }
    public BigDecimal getMonthlyWasteGoalKg() { return monthlyWasteGoalKg; }
    public void setMonthlyWasteGoalKg(BigDecimal monthlyWasteGoalKg) { this.monthlyWasteGoalKg = monthlyWasteGoalKg; }
    public boolean isEmailNotifications() { return emailNotifications; }
    public void setEmailNotifications(boolean emailNotifications) { this.emailNotifications = emailNotifications; }
    public Integer getExpiryAlertDays() { return expiryAlertDays; }
    public void setExpiryAlertDays(Integer expiryAlertDays) { this.expiryAlertDays = expiryAlertDays; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
}
