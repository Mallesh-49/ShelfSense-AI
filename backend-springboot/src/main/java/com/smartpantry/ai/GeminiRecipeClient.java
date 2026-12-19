package com.smartpantry.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartpantry.dto.RecipeDtos.RecipeIngredientDto;
import com.smartpantry.entity.PantryItem;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Component
public class GeminiRecipeClient {

    private static final Logger log = LoggerFactory.getLogger(GeminiRecipeClient.class);

    private final String apiKey;
    private final String model;
    private final String baseUrl;
    private final ObjectMapper objectMapper;
    private final RuleBasedRecipeEngine fallbackEngine;
    private final HttpClient httpClient;

    public GeminiRecipeClient(
            @Value("${app.ai.gemini-api-key:}") String apiKey,
            @Value("${app.ai.gemini-model:gemini-helium}") String model,
            @Value("${app.ai.gemini-base-url:https://generativelanguage.googleapis.com/v1beta/interactions}") String baseUrl,
            ObjectMapper objectMapper,
            RuleBasedRecipeEngine fallbackEngine) {
        this.apiKey = apiKey;
        this.model = model;
        this.baseUrl = baseUrl;
        this.objectMapper = objectMapper;
        this.fallbackEngine = fallbackEngine;
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
    }

    public record AiResult(String source, String notice, List<RuleBasedRecipeEngine.GeneratedRecipeCandidate> recipes) {}

    public AiResult generateRecipes(
            List<PantryItem> pantry,
            String cuisine,
            String diet,
            List<String> selectedNames,
            Integer maxPrepMinutes,
            BigDecimal maxBudgetInr,
            String customPrompt) {

        if (apiKey == null || apiKey.isBlank()) {
            return new AiResult(
                    "rule_based",
                    "GEMINI_API_KEY is not configured; using built-in Indian rule-based engine.",
                    fallbackEngine.suggest(pantry, cuisine, selectedNames, maxPrepMinutes)
            );
        }

        try {
            StringBuilder inventory = new StringBuilder();
            for (PantryItem item : pantry) {
                long days = ChronoUnit.DAYS.between(LocalDate.now(), item.getExpirationDate());
                inventory.append(String.format("- %s (%s %s, %s, expires in %d days)%n",
                        item.getName(), item.getQuantity(), item.getUnit(), item.getCategory(), days));
            }

            String prompt = """
                    Generate 3 affordable Indian home recipes prioritizing ingredients expiring within 7 days.
                    Cuisine: %s | Diet: %s | Max prep: %d min | Max budget: INR %s
                    Note: %s
                    Pantry:
                    %s
                    Return strictly valid JSON: {"recipes":[{"title":"","cuisine":"","description":"","prepTimeMinutes":25,"servings":4,"estimatedCostInr":120,"dietaryType":"","expiringIngredientsUsed":[],"expiringBenefitSummary":"","ingredients":[{"name":"","quantity":"","unit":"","isAvailable":true,"substitute":""}],"instructions":[]}]}
                    """.formatted(
                    cuisine, diet, maxPrepMinutes != null ? maxPrepMinutes : 35,
                    maxBudgetInr != null ? maxBudgetInr : new BigDecimal("200"),
                    customPrompt != null ? customPrompt : "Everyday nutritious meals",
                    inventory
            );

            Map<String, Object> payload = Map.of(
                    "model", model,
                    "input", prompt,
                    "store", false,
                    "response_format", Map.of("type", "text", "mime_type", "application/json")
            );

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl))
                    .timeout(Duration.ofSeconds(30))
                    .header("Content-Type", "application/json")
                    .header("x-goog-api-key", apiKey)
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 400) {
                throw new IllegalStateException("Gemini API returned status " + response.statusCode());
            }

            JsonNode root = objectMapper.readTree(response.body());
            String outputText = root.path("output_text").asText("");
            if (outputText.isBlank()) {
                throw new IllegalStateException("Empty Gemini output_text");
            }

            JsonNode parsed = objectMapper.readTree(outputText);
            List<RuleBasedRecipeEngine.GeneratedRecipeCandidate> list = new ArrayList<>();
            for (JsonNode r : parsed.path("recipes")) {
                List<String> expiring = new ArrayList<>();
                r.path("expiringIngredientsUsed").forEach(n -> expiring.add(n.asText()));
                List<String> instructions = new ArrayList<>();
                r.path("instructions").forEach(n -> instructions.add(n.asText()));
                List<RecipeIngredientDto> ings = new ArrayList<>();
                for (JsonNode ing : r.path("ingredients")) {
                    String ingName = ing.path("name").asText();
                    Long matchedId = pantry.stream()
                            .filter(p -> p.getName().toLowerCase().contains(ingName.toLowerCase()))
                            .map(PantryItem::getId).findFirst().orElse(null);
                    ings.add(new RecipeIngredientDto(
                            ingName,
                            ing.path("quantity").asText("1"),
                            ing.path("unit").asText(""),
                            ing.path("isAvailable").asBoolean(matchedId != null),
                            ing.path("substitute").asText(null),
                            matchedId
                    ));
                }
                list.add(new RuleBasedRecipeEngine.GeneratedRecipeCandidate(
                        r.path("title").asText(),
                        r.path("cuisine").asText(cuisine),
                        r.path("description").asText(""),
                        r.path("prepTimeMinutes").asInt(25),
                        r.path("servings").asInt(4),
                        BigDecimal.valueOf(r.path("estimatedCostInr").asDouble(100)),
                        r.path("dietaryType").asText(diet),
                        expiring,
                        r.path("expiringBenefitSummary").asText(""),
                        instructions,
                        "ai",
                        ings
                ));
            }
            if (list.isEmpty()) {
                throw new IllegalStateException("No recipes returned by AI");
            }
            return new AiResult("ai", null, list);
        } catch (Exception ex) {
            log.warn("Gemini call failed, switching to rule-based fallback: {}", ex.getMessage());
            return new AiResult(
                    "rule_based",
                    "AI service unavailable; showing rule-based Indian recommendations.",
                    fallbackEngine.suggest(pantry, cuisine, selectedNames, maxPrepMinutes)
            );
        }
    }
}
