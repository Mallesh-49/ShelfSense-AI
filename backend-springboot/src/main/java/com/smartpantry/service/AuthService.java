package com.smartpantry.service;

import com.smartpantry.dto.AuthDtos.*;
import com.smartpantry.entity.Role;
import com.smartpantry.entity.User;
import com.smartpantry.exception.ApiException;
import com.smartpantry.exception.ResourceNotFoundException;
import com.smartpantry.mapper.PantryMapper;
import com.smartpantry.repository.UserRepository;
import com.smartpantry.security.JwtService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final PantryMapper mapper;

    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            PantryMapper mapper) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.mapper = mapper;
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        if (userRepository.existsByEmailIgnoreCase(req.email())) {
            throw new ApiException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }
        User user = new User();
        user.setEmail(req.email().trim().toLowerCase());
        user.setPasswordHash(passwordEncoder.encode(req.password()));
        user.setDisplayName(req.displayName().trim());
        user.setRole(Role.USER);
        if (req.preferredCuisine() != null && !req.preferredCuisine().isBlank()) {
            user.setPreferredCuisine(req.preferredCuisine().trim());
        }
        if (req.dietaryPreference() != null && !req.dietaryPreference().isBlank()) {
            user.setDietaryPreference(req.dietaryPreference().trim());
        }
        User saved = userRepository.save(user);
        String token = jwtService.generateToken(saved.getEmail(), saved.getRole().name());
        return new AuthResponse(token, mapper.toProfile(saved));
    }

    public AuthResponse login(LoginRequest req) {
        User user = userRepository.findByEmailIgnoreCase(req.email().trim())
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password."));
        if (!passwordEncoder.matches(req.password(), user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
        }
        String token = jwtService.generateToken(user.getEmail(), user.getRole().name());
        return new AuthResponse(token, mapper.toProfile(user));
    }

    public User getCurrentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getName() == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Authentication required.");
        }
        return userRepository.findByEmailIgnoreCase(auth.getName())
                .orElseThrow(() -> new ResourceNotFoundException("User account not found."));
    }

    @Transactional
    public UserProfileResponse updateProfile(UpdateProfileRequest req) {
        User user = getCurrentUser();
        if (req.displayName() != null) user.setDisplayName(req.displayName().trim());
        if (req.preferredCuisine() != null) user.setPreferredCuisine(req.preferredCuisine().trim());
        if (req.dietaryPreference() != null) user.setDietaryPreference(req.dietaryPreference().trim());
        if (req.householdSize() != null) user.setHouseholdSize(req.householdSize());
        if (req.monthlyBudgetInr() != null) user.setMonthlyBudgetInr(req.monthlyBudgetInr());
        if (req.monthlyWasteGoalKg() != null) user.setMonthlyWasteGoalKg(req.monthlyWasteGoalKg());
        if (req.emailNotifications() != null) user.setEmailNotifications(req.emailNotifications());
        if (req.expiryAlertDays() != null) user.setExpiryAlertDays(req.expiryAlertDays());
        return mapper.toProfile(userRepository.save(user));
    }
}
