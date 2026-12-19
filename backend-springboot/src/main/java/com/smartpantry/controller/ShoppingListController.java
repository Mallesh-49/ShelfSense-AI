package com.smartpantry.controller;

import com.smartpantry.dto.ShoppingDtos.*;
import com.smartpantry.service.AuthService;
import com.smartpantry.service.ShoppingListService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/shopping-lists")
public class ShoppingListController {

    private final ShoppingListService service;
    private final AuthService authService;

    public ShoppingListController(ShoppingListService service, AuthService authService) {
        this.service = service;
        this.authService = authService;
    }

    @GetMapping
    public ShoppingListResponse getActive() {
        return service.getActiveList(authService.getCurrentUser());
    }

    @PostMapping
    public ResponseEntity<ShoppingListResponse> create(@Valid @RequestBody CreateShoppingListRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(service.createList(authService.getCurrentUser(), req));
    }

    @PostMapping("/{id}/items")
    public ResponseEntity<ShoppingItemResponse> addItem(
            @PathVariable Long id, @Valid @RequestBody AddShoppingItemRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(service.addItem(authService.getCurrentUser(), id, req));
    }

    @PutMapping("/items/{itemId}")
    public ShoppingItemResponse updateItem(
            @PathVariable Long itemId, @RequestBody UpdateShoppingItemRequest req) {
        return service.updatePurchased(authService.getCurrentUser(), itemId, req.isPurchased());
    }
}
