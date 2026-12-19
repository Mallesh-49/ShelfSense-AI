# Smart Pantry AI — Java 21 Spring Boot Backend

Complete production-oriented Spring Boot 3.4 backend matching the Smart Pantry AI architecture:

- **Java 21 + Spring Boot 3.4.1**
- **Spring Security + JWT (JJWT 0.12.6) + BCrypt**
- **Spring Data JPA / Hibernate (`ddl-auto: validate`)**
- **PostgreSQL + Flyway Migrations (`V1__init_schema.sql`, `V2__seed_achievements.sql`)**
- **Swagger / OpenAPI 3 (`/swagger-ui.html`)**
- **Spring Scheduler** (daily deduplicated expiration checks)
- **Google Gemini Interactions API Client + Rule-Based Indian Recipe Fallback**
- **JUnit 5 Unit Tests**

## Prerequisites

- Java 21+
- Maven 3.9+
- PostgreSQL 15+

## Quick Start

1. Copy `.env.example` to your shell environment or IDE run configuration and fill in real values:
   - `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`
   - `JWT_SECRET` (minimum 32 characters)
   - `GEMINI_API_KEY` (optional — falls back to the built-in Indian rule-based engine if blank)
2. Create the PostgreSQL database:
   ```sql
   CREATE DATABASE smart_pantry;
   ```
3. Build, test, and run:
   ```bash
   cd backend-springboot
   mvn test
   mvn spring-boot:run
   ```
4. Open Swagger API docs at `http://localhost:8080/swagger-ui.html`.

## Connecting to the React Frontend

The frontend calls `/api/*`. In `vite.config.ts`, you can proxy `/api` to `http://localhost:8080` when running the Spring Boot server locally. *(Note: the AI Studio preview environment runs the Node.js/Express server in root `server.ts` because Java/Maven are not available in this sandbox.)*
