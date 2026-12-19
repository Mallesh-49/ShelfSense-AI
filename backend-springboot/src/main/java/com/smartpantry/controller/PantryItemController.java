package com.smartpantry.controller;

import com.smartpantry.dto.PantryItemDtos.*;
import com.smartpantry.service.AuthService;
import com.smartpantry.service.PantryItemService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/items")
public class PantryItemController {

    private final PantryItemService service;
    private final AuthService authService;

    public PantryItemController(PantryItemService service, AuthService authService) {
        this.service = service;
        this.authService = authService;
    }

    @GetMapping
    public List<PantryItemResponse> list(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String status) {
        return service.listItems(authService.getCurrentUser(), search, category, status);
    }

    @PostMapping
    public ResponseEntity<PantryItemResponse> create(@Valid @RequestBody PantryItemRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(service.create(authService.getCurrentUser(), req));
    }

    @GetMapping("/{id}")
    public PantryItemResponse getById(@PathVariable Long id) {
        return service.getById(authService.getCurrentUser(), id);
    }

    @PutMapping("/{id}")
    public PantryItemResponse update(@PathVariable Long id, @Valid @RequestBody PantryItemRequest req) {
        return service.update(authService.getCurrentUser(), id, req);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(authService.getCurrentUser(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/expiring")
    public List<PantryItemResponse> expiring() {
        return service.getExpiring(authService.getCurrentUser());
    }

    @GetMapping("/expired")
    public List<PantryItemResponse> expired() {
        return service.getExpired(authService.getCurrentUser());
    }
}
