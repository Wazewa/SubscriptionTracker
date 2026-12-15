package ru.ivt.subscriptiontracker.app.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private static final long WINDOW_MS = 60_000;
    private static final Set<String> AUTH_PATHS = Set.of(
            "/api/auth/login",
            "/api/auth/register",
            "/api/auth/vk",
            "/api/auth/forgot-password",
            "/api/auth/reset-password",
            "/api/auth/reset-password/validate"
    );

    private final int authLimit;
    private final int apiLimit;
    private final Map<String, Window> windows = new ConcurrentHashMap<>();

    public RateLimitFilter(
            @Value("${rate-limit.auth-per-minute:10}") int authLimit,
            @Value("${rate-limit.api-per-minute:120}") int apiLimit
    ) {
        this.authLimit = authLimit;
        this.apiLimit = apiLimit;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {

        if ("OPTIONS".equals(request.getMethod())) {
            filterChain.doFilter(request, response);
            return;
        }

        boolean auth = AUTH_PATHS.contains(request.getRequestURI());
        int limit = auth ? authLimit : apiLimit;
        String key = (auth ? "auth:" : "api:") + resolveClientIp(request);
        long now = System.currentTimeMillis();

        if (windows.size() > 10_000) {
            windows.values().removeIf(w -> now - w.start >= WINDOW_MS);
        }

        Window window = windows.compute(key, (k, old) -> {
            if (old == null || now - old.start >= WINDOW_MS) {
                return new Window(now);
            }
            old.count.incrementAndGet();
            return old;
        });

        if (window.count.get() > limit) {
            long retryAfter = Math.max(1, (WINDOW_MS - (now - window.start)) / 1000);
            response.setStatus(429);
            response.setHeader("Retry-After", String.valueOf(retryAfter));
            response.setContentType("application/json");
            response.setCharacterEncoding("UTF-8");
            response.getWriter().write("""
                    {"timestamp": "%s", "status": 429, "message": "Too many requests"}"""
                    .formatted(Instant.now()));
            return;
        }

        filterChain.doFilter(request, response);
    }

    private String resolveClientIp(HttpServletRequest request) {
        String forwardedFor = request.getHeader("X-Forwarded-For");
        if (forwardedFor != null) {
            for (String part : forwardedFor.split(",")) {
                String ip = normalizeIp(part);
                if (ip != null) {
                    return ip;
                }
            }
        }

        String realIp = normalizeIp(request.getHeader("X-Real-IP"));
        if (realIp != null) {
            return realIp;
        }

        return request.getRemoteAddr();
    }

    private String normalizeIp(String raw) {
        if (raw == null) {
            return null;
        }

        String candidate = raw.trim();
        if (candidate.isEmpty() || "unknown".equalsIgnoreCase(candidate)) {
            return null;
        }

        if (candidate.startsWith("[")) {
            int closingBracket = candidate.indexOf(']');
            if (closingBracket > 1) {
                candidate = candidate.substring(1, closingBracket);
            }
        } else if (candidate.indexOf(':') == candidate.lastIndexOf(':')
                && candidate.indexOf('.') > 0) {
            int colon = candidate.indexOf(':');
            if (candidate.substring(colon + 1).matches("\\d{1,5}")) {
                candidate = candidate.substring(0, colon);
            }
        }

        return isIpLiteral(candidate) ? candidate : null;
    }

    private boolean isIpLiteral(String value) {
        if (value.indexOf(':') >= 0) {
            if (!value.matches("[0-9a-fA-F:.]+")) {
                return false;
            }
            try {
                return InetAddress.getByName(value) instanceof Inet6Address;
            } catch (UnknownHostException exception) {
                return false;
            }
        }

        String[] parts = value.split("\\.", -1);
        if (parts.length != 4) {
            return false;
        }

        for (String part : parts) {
            if (part.isEmpty() || part.length() > 3
                    || !part.chars().allMatch(Character::isDigit)) {
                return false;
            }
            if (Integer.parseInt(part) > 255) {
                return false;
            }
        }
        return true;
    }

    private static final class Window {
        final long start;
        final AtomicInteger count = new AtomicInteger(1);

        Window(long start) {
            this.start = start;
        }
    }
}