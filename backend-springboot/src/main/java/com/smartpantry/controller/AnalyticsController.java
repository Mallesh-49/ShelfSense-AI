package com.smartpantry.controller;

import com.smartpantry.dto.AnalyticsDtos.*;
import com.smartpantry.service.AnalyticsService;
import com.smartpantry.service.AuthService;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/analytics")
public class AnalyticsController {

    private final AnalyticsService analyticsService;
    private final AuthService authService;

    public AnalyticsController(AnalyticsService analyticsService, AuthService authService) {
        this.analyticsService = analyticsService;
        this.authService = authService;
    }

    @GetMapping("/dashboard")
    public DashboardResponse dashboard() {
        return analyticsService.dashboard(authService.getCurrentUser());
    }

    @GetMapping("/waste-trends")
    public WasteTrendsResponse wasteTrends() {
        return analyticsService.wasteTrends(authService.getCurrentUser());
    }

    @GetMapping("/category-distribution")
    public List<CategoryDistributionPoint> categoryDistribution() {
        return analyticsService.categoryDistribution(authService.getCurrentUser());
    }
}
