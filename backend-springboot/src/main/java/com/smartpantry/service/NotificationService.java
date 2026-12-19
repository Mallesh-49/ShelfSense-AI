package com.smartpantry.service;

import com.smartpantry.dto.AnalyticsDtos.NotificationDto;
import com.smartpantry.entity.Notification;
import com.smartpantry.entity.PantryItem;
import com.smartpantry.entity.User;
import com.smartpantry.exception.ResourceNotFoundException;
import com.smartpantry.repository.NotificationRepository;
import com.smartpantry.repository.PantryItemRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Service
public class NotificationService {

    private final NotificationRepository notificationRepository;
    private final PantryItemRepository pantryItemRepository;

    public NotificationService(
            NotificationRepository notificationRepository,
            PantryItemRepository pantryItemRepository) {
        this.notificationRepository = notificationRepository;
        this.pantryItemRepository = pantryItemRepository;
    }

    @Transactional
    public void syncExpirationAlerts(User user) {
        List<PantryItem> items = pantryItemRepository.findByUserIdOrderByExpirationDateAsc(user.getId());
        LocalDate today = LocalDate.now();
        int alertDays = user.getExpiryAlertDays() != null ? user.getExpiryAlertDays() : 5;

        for (PantryItem item : items) {
            long days = ChronoUnit.DAYS.between(today, item.getExpirationDate());
            String severity;
            String title;
            String message;

            if (days < 0) {
                severity = "EXPIRED";
                title = item.getName() + " has expired";
                message = "Expired " + Math.abs(days) + " day(s) ago. Inspect before using or record as wasted.";
            } else if (days <= 2) {
                severity = "URGENT";
                title = item.getName() + (days == 0 ? " expires today" : " expires in " + days + " day(s)");
                message = item.getQuantity() + " " + item.getUnit() + " in " + item.getStorageLocation() + " should be used soon.";
            } else if (days <= alertDays) {
                severity = "WARNING";
                title = item.getName() + " expiring in " + days + " days";
                message = "Plan a recipe with " + item.getQuantity() + " " + item.getUnit() + " stored in " + item.getStorageLocation() + ".";
            } else {
                continue;
            }

            String eventKey = "expiry:" + item.getId() + ":" + item.getExpirationDate() + ":" + severity;
            if (!notificationRepository.existsByUserIdAndEventKey(user.getId(), eventKey)) {
                Notification n = new Notification();
                n.setUser(user);
                n.setPantryItem(item);
                n.setEventKey(eventKey);
                n.setTitle(title);
                n.setMessage(message);
                n.setSeverity(severity);
                notificationRepository.save(n);
            }
        }
    }

    public List<NotificationDto> listForUser(Long userId) {
        return notificationRepository.findByUserIdOrderByCreatedAtDesc(userId).stream()
                .map(n -> new NotificationDto(
                        n.getId(), n.getTitle(), n.getMessage(),
                        n.getSeverity(), n.isRead(), n.getCreatedAt().toString()))
                .toList();
    }

    @Transactional
    public NotificationDto markRead(Long userId, Long notificationId) {
        Notification n = notificationRepository.findByIdAndUserId(notificationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Notification not found."));
        n.setRead(true);
        Notification saved = notificationRepository.save(n);
        return new NotificationDto(
                saved.getId(), saved.getTitle(), saved.getMessage(),
                saved.getSeverity(), saved.isRead(), saved.getCreatedAt().toString());
    }
}
