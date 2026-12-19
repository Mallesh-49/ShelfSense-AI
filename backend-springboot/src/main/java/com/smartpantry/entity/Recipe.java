package com.smartpantry.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "recipes")
public class Recipe {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 180)
    private String title;

    @Column(nullable = false, length = 60)
    private String cuisine;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String description;

    @Column(name = "prep_time_minutes", nullable = false)
    private Integer prepTimeMinutes;

    @Column(nullable = false)
    private Integer servings = 4;

    @Column(name = "estimated_cost_inr", nullable = false, precision = 10, scale = 2)
    private BigDecimal estimatedCostInr = BigDecimal.ZERO;

    @Column(name = "dietary_type", nullable = false, length = 60)
    private String dietaryType = "Vegetarian";

    @Column(name = "expiring_ingredients_used", nullable = false, columnDefinition = "TEXT")
    private String expiringIngredientsUsed = "";

    @Column(name = "expiring_benefit_summary", nullable = false, length = 300)
    private String expiringBenefitSummary = "";

    @Column(nullable = false, columnDefinition = "TEXT")
    private String instructions;

    @Column(nullable = false, length = 30)
    private String source = "ai";

    @Column(name = "is_saved", nullable = false)
    private boolean saved = true;

    @OneToMany(mappedBy = "recipe", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<RecipeIngredient> ingredients = new ArrayList<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @PrePersist
    void onCreate() {
        this.createdAt = OffsetDateTime.now();
    }

    public Long getId() { return id; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getCuisine() { return cuisine; }
    public void setCuisine(String cuisine) { this.cuisine = cuisine; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public Integer getPrepTimeMinutes() { return prepTimeMinutes; }
    public void setPrepTimeMinutes(Integer prepTimeMinutes) { this.prepTimeMinutes = prepTimeMinutes; }
    public Integer getServings() { return servings; }
    public void setServings(Integer servings) { this.servings = servings; }
    public BigDecimal getEstimatedCostInr() { return estimatedCostInr; }
    public void setEstimatedCostInr(BigDecimal estimatedCostInr) { this.estimatedCostInr = estimatedCostInr; }
    public String getDietaryType() { return dietaryType; }
    public void setDietaryType(String dietaryType) { this.dietaryType = dietaryType; }
    public String getExpiringIngredientsUsed() { return expiringIngredientsUsed; }
    public void setExpiringIngredientsUsed(String expiringIngredientsUsed) { this.expiringIngredientsUsed = expiringIngredientsUsed; }
    public String getExpiringBenefitSummary() { return expiringBenefitSummary; }
    public void setExpiringBenefitSummary(String expiringBenefitSummary) { this.expiringBenefitSummary = expiringBenefitSummary; }
    public String getInstructions() { return instructions; }
    public void setInstructions(String instructions) { this.instructions = instructions; }
    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }
    public boolean isSaved() { return saved; }
    public void setSaved(boolean saved) { this.saved = saved; }
    public List<RecipeIngredient> getIngredients() { return ingredients; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
}
