package com.smartpantry.ai;

import com.smartpantry.dto.RecipeDtos.RecipeIngredientDto;
import com.smartpantry.entity.PantryItem;
import org.springframework.stereotype.Component;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Component
public class RuleBasedRecipeEngine {

    public record GeneratedRecipeCandidate(
            String title,
            String cuisine,
            String description,
            int prepTimeMinutes,
            int servings,
            BigDecimal estimatedCostInr,
            String dietaryType,
            List<String> expiringIngredientsUsed,
            String expiringBenefitSummary,
            List<String> instructions,
            String source,
            List<RecipeIngredientDto> ingredients
    ) {}

    private record Template(
            String title,
            String cuisine,
            String description,
            int prepTime,
            int servings,
            BigDecimal cost,
            List<ReqIngredient> reqs,
            List<String> steps
    ) {}

    private record ReqIngredient(List<String> keywords, String name, String qty, String unit, String substitute) {}

    private static final List<Template> TEMPLATES = List.of(
        new Template(
            "Aloo Palak (Spinach & Potato Curry)", "North Indian",
            "Comforting iron-rich spinach and potatoes tempered with cumin, garlic, and turmeric.",
            25, 4, new BigDecimal("95.00"),
            List.of(
                new ReqIngredient(List.of("spinach", "palak"), "Spinach", "1", "bunch", "Methi leaves"),
                new ReqIngredient(List.of("potato", "aloo"), "Potatoes", "3", "pieces", "Paneer or sweet potato"),
                new ReqIngredient(List.of("onion"), "Onion", "1", "piece", "Shallots"),
                new ReqIngredient(List.of("tomato"), "Tomatoes", "2", "pieces", "2 tbsp curd")
            ),
            List.of(
                "Wash and chop spinach finely; cube peeled potatoes.",
                "Saute cumin and onions in oil until golden, then add tomatoes and turmeric.",
                "Cook potatoes covered with a splash of water until tender.",
                "Fold in spinach for 4 minutes and serve warm with rice or chapati."
            )
        ),
        new Template(
            "One-Pot Vegetable Pulao", "South Indian",
            "Fragrant rice simmered with caramelized onions, juicy tomatoes, potatoes, and whole spices.",
            25, 4, new BigDecimal("110.00"),
            List.of(
                new ReqIngredient(List.of("rice", "basmati", "sona"), "Rice", "300", "grams", "Brown rice"),
                new ReqIngredient(List.of("onion"), "Onions", "2", "pieces", "Shallots"),
                new ReqIngredient(List.of("tomato"), "Tomatoes", "2", "pieces", "Lemon juice"),
                new ReqIngredient(List.of("potato", "aloo"), "Potatoes", "2", "pieces", "Carrots or peas")
            ),
            List.of(
                "Rinse and soak rice for 15 minutes.",
                "Heat ghee with whole spices, saute onions, tomatoes, and potatoes.",
                "Add drained rice and double the water; pressure cook for 1 whistle.",
                "Fluff gently and serve with cucumber raita."
            )
        ),
        new Template(
            "Andhra Tomato Dal (Pappu)", "Andhra",
            "Tangy yellow toor dal simmered with ripe tomatoes and finished with garlic-curry leaf tadka.",
            25, 4, new BigDecimal("80.00"),
            List.of(
                new ReqIngredient(List.of("dal", "toor", "lentil", "moong"), "Toor Dal", "200", "grams", "Moong dal"),
                new ReqIngredient(List.of("tomato"), "Tomatoes", "3", "pieces", "Tamarind pulp"),
                new ReqIngredient(List.of("onion"), "Onion", "1", "piece", "Shallots")
            ),
            List.of(
                "Pressure cook rinsed dal with tomatoes, onion, green chilli, and turmeric for 3–4 whistles.",
                "Mash lightly, add salt, and adjust consistency with hot water.",
                "Prepare tadka in ghee with mustard seeds, garlic, dried red chilli, and curry leaves.",
                "Pour sizzling tadka over hot dal and serve with steamed rice."
            )
        ),
        new Template(
            "Palak Rice", "South Indian",
            "Aromatic green rice cooked with blended spinach, onions, and mild warming spices.",
            20, 3, new BigDecimal("85.00"),
            List.of(
                new ReqIngredient(List.of("spinach", "palak"), "Spinach", "1", "bunch", "Coriander & mint"),
                new ReqIngredient(List.of("rice"), "Rice", "250", "grams", "Poha"),
                new ReqIngredient(List.of("onion"), "Onion", "1", "piece", "Spring onion")
            ),
            List.of(
                "Blend washed spinach with green chilli and a splash of water.",
                "Saute onions with cumin and garam masala, then cook spinach puree for 5 minutes.",
                "Toss in cooked rice and salt; serve hot with curd."
            )
        )
    );

    public List<GeneratedRecipeCandidate> suggest(
            List<PantryItem> pantry, String preferredCuisine, List<String> selectedNames, Integer maxPrepMinutes) {
        Set<String> selectedLower = new HashSet<>();
        if (selectedNames != null) {
            selectedNames.forEach(n -> selectedLower.add(n.toLowerCase()));
        }

        List<Map.Entry<Integer, GeneratedRecipeCandidate>> scored = new ArrayList<>();
        for (Template t : TEMPLATES) {
            if (maxPrepMinutes != null && t.prepTime() > maxPrepMinutes) continue;
            int score = t.cuisine().equalsIgnoreCase(preferredCuisine) ? 3 : 0;
            List<String> expiringUsed = new ArrayList<>();
            List<RecipeIngredientDto> ings = new ArrayList<>();

            for (ReqIngredient req : t.reqs()) {
                Optional<PantryItem> match = pantry.stream()
                        .filter(p -> req.keywords().stream().anyMatch(kw -> p.getName().toLowerCase().contains(kw)))
                        .findFirst();
                if (match.isPresent()) {
                    PantryItem item = match.get();
                    long days = ChronoUnit.DAYS.between(LocalDate.now(), item.getExpirationDate());
                    score += 4;
                    if (selectedLower.contains(item.getName().toLowerCase())) score += 5;
                    if (days <= 7) {
                        score += days <= 2 ? 8 : 5;
                        expiringUsed.add(item.getName());
                    }
                    ings.add(new RecipeIngredientDto(req.name(), req.qty(), req.unit(), true, req.substitute(), item.getId()));
                } else {
                    ings.add(new RecipeIngredientDto(req.name(), req.qty(), req.unit(), false, req.substitute(), null));
                }
            }

            String summary = expiringUsed.isEmpty()
                    ? "Uses staple ingredients from your pantry."
                    : "Helps consume " + String.join(", ", expiringUsed) + " before expiration.";

            scored.add(Map.entry(score, new GeneratedRecipeCandidate(
                    t.title(), t.cuisine(), t.description(), t.prepTime(), t.servings(),
                    t.cost(), "Vegetarian", expiringUsed, summary, t.steps(), "rule_based", ings
            )));
        }

        return scored.stream()
                .sorted((a, b) -> Integer.compare(b.getKey(), a.getKey()))
                .limit(3)
                .map(Map.Entry::getValue)
                .toList();
    }
}
