package com.smartpantry.controller;

import com.smartpantry.dto.AnalyticsDtos.NotificationDto;
import com.smartpantry.service.AuthService;
import com.smartpantry.service.NotificationService;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationService notificationService;
    private final AuthService authService;

    public NotificationController(NotificationService notificationService, AuthService authService) {
        this.notificationService = notificationService;
        this.authService = authService;
    }

    @GetMapping
    public List<NotificationDto> list() {
        var user = authService.getCurrentUser();
        notificationService.syncExpirationAlerts(user);
        return notificationService.listForUser(user.getId());
    }

    @PutMapping("/{id}/read")
    public NotificationDto markRead(@PathVariable Long id) {
        return notificationService.markRead(authService.getCurrentUser().getId(), id);
    }
}
