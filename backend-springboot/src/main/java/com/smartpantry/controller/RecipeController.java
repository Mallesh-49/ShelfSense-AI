package com.smartpantry.controller;

import com.smartpantry.dto.RecipeDtos.*;
import com.smartpantry.service.AuthService;
import com.smartpantry.service.RecipeService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/recipes")
public class RecipeController {

    private final RecipeService recipeService;
    private final AuthService authService;

    public RecipeController(RecipeService recipeService, AuthService authService) {
        this.recipeService = recipeService;
        this.authService = authService;
    }

    @GetMapping("/suggest")
    public List<RecipeResponse> suggest() {
        return recipeService.listSaved(authService.getCurrentUser());
    }

    @PostMapping("/ai-generate")
    public GenerateRecipeResponse generate(@RequestBody GenerateRecipeRequest request) {
        return recipeService.generateAndSave(authService.getCurrentUser(), request);
    }

    @GetMapping("/{id}")
    public RecipeResponse getById(@PathVariable Long id) {
        return recipeService.getById(authService.getCurrentUser(), id);
    }

    @PostMapping("/{id}/confirm-cooked")
    public ResponseEntity<Map<String, Object>> confirmCooked(@PathVariable Long id) {
        int logged = recipeService.confirmCooked(authService.getCurrentUser(), id);
        return ResponseEntity.ok(Map.of("confirmed", true, "loggedCount", logged));
    }
}
