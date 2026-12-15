package ru.ivt.subscriptiontracker.app.security;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

class RateLimitFilterTest {

    private RateLimitFilter filter;

    @BeforeEach
    void setUp() {
        filter = new RateLimitFilter(2, 100);
    }

    @Test
    void separatesClientsByForwardedFor() throws Exception {
        assertThat(request("203.0.113.10", null).getStatus()).isEqualTo(200);
        assertThat(request("203.0.113.10", null).getStatus()).isEqualTo(200);
        assertThat(request("203.0.113.10", null).getStatus()).isEqualTo(429);
        assertThat(request("203.0.113.11", null).getStatus()).isEqualTo(200);
    }

    @Test
    void usesFirstAddressFromForwardedChain() throws Exception {
        String chainForDesktop = "203.0.113.10, 10.0.0.1";
        String chainForPhone = "203.0.113.11, 10.0.0.1";

        assertThat(request(chainForDesktop, null).getStatus()).isEqualTo(200);
        assertThat(request(chainForDesktop, null).getStatus()).isEqualTo(200);
        assertThat(request(chainForDesktop, null).getStatus()).isEqualTo(429);
        assertThat(request(chainForPhone, null).getStatus()).isEqualTo(200);
    }

    @Test
    void fallsBackToRealIpThenRemoteAddress() throws Exception {
        assertThat(request(null, "203.0.113.20").getStatus()).isEqualTo(200);
        assertThat(request(null, "203.0.113.20").getStatus()).isEqualTo(200);
        assertThat(request(null, "203.0.113.20").getStatus()).isEqualTo(429);

        assertThat(request(null, null).getStatus()).isEqualTo(200);
        assertThat(request(null, null).getStatus()).isEqualTo(200);
        assertThat(request(null, null).getStatus()).isEqualTo(429);
    }

    @Test
    void ignoresInvalidForwardedAddress() throws Exception {
        assertThat(request("unknown, not-an-ip", null).getStatus()).isEqualTo(200);
        assertThat(request("unknown, not-an-ip", null).getStatus()).isEqualTo(200);
        assertThat(request("unknown, not-an-ip", null).getStatus()).isEqualTo(429);
    }

    private MockHttpServletResponse request(String forwardedFor, String realIp)
            throws Exception {
        MockHttpServletRequest request =
                new MockHttpServletRequest("POST", "/api/auth/login");
        request.setRemoteAddr("10.0.0.1");
        if (forwardedFor != null) {
            request.addHeader("X-Forwarded-For", forwardedFor);
        }
        if (realIp != null) {
            request.addHeader("X-Real-IP", realIp);
        }
        MockHttpServletResponse response = new MockHttpServletResponse();
        filter.doFilter(request, response, (servletRequest, servletResponse) -> {
        });
        return response;
    }
}
