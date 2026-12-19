package com.smartpantry.scheduler;

import com.smartpantry.entity.User;
import com.smartpantry.repository.UserRepository;
import com.smartpantry.service.NotificationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class ExpirationCheckScheduler {

    private static final Logger log = LoggerFactory.getLogger(ExpirationCheckScheduler.class);

    private final UserRepository userRepository;
    private final NotificationService notificationService;

    public ExpirationCheckScheduler(UserRepository userRepository, NotificationService notificationService) {
        this.userRepository = userRepository;
        this.notificationService = notificationService;
    }

    @Scheduled(cron = "${app.scheduler.expiry-check-cron:0 0 8 * * *}")
    public void runDailyExpirationCheck() {
        log.info("Starting scheduled expiration check for all households.");
        for (User user : userRepository.findAll()) {
            try {
                notificationService.syncExpirationAlerts(user);
            } catch (Exception ex) {
                log.warn("Failed expiration check for user {}: {}", user.getId(), ex.getMessage());
            }
        }
    }
}
