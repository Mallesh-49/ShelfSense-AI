package com.smartpantry.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.OffsetDateTime;

@Entity
@Table(name = "shopping_list_items")
public class ShoppingListItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "shopping_list_id", nullable = false)
    private ShoppingList shoppingList;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "item_name", nullable = false, length = 140)
    private String itemName;

    @Column(nullable = false, length = 60)
    private String category = "Other";

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal quantity = BigDecimal.ONE;

    @Column(nullable = false, length = 30)
    private String unit = "packets";

    @Column(name = "estimated_price_inr", nullable = false, precision = 10, scale = 2)
    private BigDecimal estimatedPriceInr = BigDecimal.ZERO;

    @Column(name = "is_purchased", nullable = false)
    private boolean purchased = false;

    @Column(name = "already_in_pantry", nullable = false)
    private boolean alreadyInPantry = false;

    @Column(nullable = false, length = 30)
    private String source = "manual";

    @Column(length = 220)
    private String reason;

    @Column(name = "created_at", nullable = false, updatable = false)
    private OffsetDateTime createdAt;

    @PrePersist
    void onCreate() {
        this.createdAt = OffsetDateTime.now();
    }

    public Long getId() { return id; }
    public ShoppingList getShoppingList() { return shoppingList; }
    public void setShoppingList(ShoppingList shoppingList) { this.shoppingList = shoppingList; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public String getItemName() { return itemName; }
    public void setItemName(String itemName) { this.itemName = itemName; }
    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }
    public BigDecimal getQuantity() { return quantity; }
    public void setQuantity(BigDecimal quantity) { this.quantity = quantity; }
    public String getUnit() { return unit; }
    public void setUnit(String unit) { this.unit = unit; }
    public BigDecimal getEstimatedPriceInr() { return estimatedPriceInr; }
    public void setEstimatedPriceInr(BigDecimal estimatedPriceInr) { this.estimatedPriceInr = estimatedPriceInr; }
    public boolean isPurchased() { return purchased; }
    public void setPurchased(boolean purchased) { this.purchased = purchased; }
    public boolean isAlreadyInPantry() { return alreadyInPantry; }
    public void setAlreadyInPantry(boolean alreadyInPantry) { this.alreadyInPantry = alreadyInPantry; }
    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
}
