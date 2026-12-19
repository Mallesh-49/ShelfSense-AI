package com.smartpantry.controller;

import com.smartpantry.dto.ConsumptionDtos.*;
import com.smartpantry.service.AuthService;
import com.smartpantry.service.ConsumptionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/consumption")
public class ConsumptionController {

    private final ConsumptionService service;
    private final AuthService authService;

    public ConsumptionController(ConsumptionService service, AuthService authService) {
        this.service = service;
        this.authService = authService;
    }

    @PostMapping
    public ResponseEntity<ConsumptionResponse> record(@Valid @RequestBody ConsumptionRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(service.record(authService.getCurrentUser(), req));
    }

    @GetMapping
    public List<ConsumptionResponse> list(@RequestParam(required = false) String type) {
        return service.list(authService.getCurrentUser(), type);
    }

    @GetMapping("/summary")
    public ConsumptionSummaryResponse summary() {
        return service.summary(authService.getCurrentUser());
    }
}
