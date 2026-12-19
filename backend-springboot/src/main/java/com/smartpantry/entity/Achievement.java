package com.smartpantry.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;

@Entity
@Table(name = "achievements")
public class Achievement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 60)
    private String code;

    @Column(nullable = false, length = 100)
    private String title;

    @Column(nullable = false, length = 260)
    private String description;

    @Column(name = "icon_key", nullable = false, length = 40)
    private String iconKey;

    @Column(nullable = false, length = 60)
    private String category;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal threshold;

    @Column(nullable = false, length = 40)
    private String unit;

    public Long getId() { return id; }
    public String getCode() { return code; }
    public String getTitle() { return title; }
    public String getDescription() { return description; }
    public String getIconKey() { return iconKey; }
    public String getCategory() { return category; }
    public BigDecimal getThreshold() { return threshold; }
    public String getUnit() { return unit; }
}
