package com.smartpantry.controller;

import com.smartpantry.dto.AnalyticsDtos.AchievementsResponse;
import com.smartpantry.service.AchievementService;
import com.smartpantry.service.AuthService;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/achievements")
public class AchievementController {

    private final AchievementService achievementService;
    private final AuthService authService;

    public AchievementController(AchievementService achievementService, AuthService authService) {
        this.achievementService = achievementService;
        this.authService = authService;
    }

    @GetMapping
    public AchievementsResponse list() {
        return achievementService.evaluateAndGet(authService.getCurrentUser());
    }

    @GetMapping("/progress")
    public AchievementsResponse progress() {
        return achievementService.evaluateAndGet(authService.getCurrentUser());
    }
}
