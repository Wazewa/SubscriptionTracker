FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /app

COPY pom.xml .
RUN for attempt in 1 2 3; do \
        mvn -B -U dependency:go-offline && break; \
        [ "$attempt" = 3 ] && exit 1; \
        sleep 30; \
    done

COPY src ./src
RUN for attempt in 1 2 3; do \
        mvn -B -U clean package -DskipTests && break; \
        [ "$attempt" = 3 ] && exit 1; \
        sleep 30; \
    done

FROM eclipse-temurin:25-jre-alpine
WORKDIR /app

COPY --from=build /app/target/*.jar app.jar

EXPOSE 8080

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "app.jar"]