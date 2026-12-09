package ru.ivt.subscriptiontracker.app.auth.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import ru.ivt.subscriptiontracker.app.auth.exception.InvalidResetTokenException;
import ru.ivt.subscriptiontracker.app.user.entity.PasswordResetToken;
import ru.ivt.subscriptiontracker.app.user.repository.PasswordResetTokenRepository;
import ru.ivt.subscriptiontracker.app.user.entity.User;
import ru.ivt.subscriptiontracker.app.user.repository.UserRepository;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Locale;

@Slf4j
@Service
public class PasswordResetService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final PasswordResetTokenRepository tokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final PasswordResetMailService mailService;
    private final TransactionTemplate tx;
    private final Duration ttl;

    public PasswordResetService(
            UserRepository userRepository,
            PasswordResetTokenRepository tokenRepository,
            PasswordEncoder passwordEncoder,
            PasswordResetMailService mailService,
            TransactionTemplate tx,
            @Value("${password-reset.ttl-minutes:30}") long ttlMinutes
    ) {
        this.userRepository = userRepository;
        this.tokenRepository = tokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.mailService = mailService;
        this.tx = tx;
        this.ttl = Duration.ofMinutes(ttlMinutes);
    }

    public void requestReset(String email) {
        String normalized = email.trim().toLowerCase(Locale.ROOT);
        User user = userRepository.findByEmailIgnoreCase(normalized).orElse(null);
        if (user == null || user.getPasswordHash() == null) {
            log.info("Password reset requested for unknown or passwordless account");
            return;
        }

        String rawToken = generateToken();
        String tokenHash = hash(rawToken);
        Instant now = Instant.now();
        Long userId = user.getUserId();

        tx.executeWithoutResult(status -> {
            tokenRepository.invalidateActive(userId, now);
            tokenRepository.save(new PasswordResetToken(user, tokenHash, now.plus(ttl)));
        });

        mailService.sendPasswordReset(user.getEmail(), rawToken);
        log.info("Password reset token issued for userId={}", user.getUserId());
    }

    @Transactional(readOnly = true)
    public void validateToken(String rawToken) {
        tokenRepository.findByTokenHash(hash(rawToken.trim()))
                .filter(t -> t.isUsableAt(Instant.now()))
                .orElseThrow(InvalidResetTokenException::new);
    }
    
    @Transactional
    public void resetPassword(String rawToken, String newPassword) {
        Instant now = Instant.now();
        PasswordResetToken token = tokenRepository.findByTokenHashForUpdate(hash(rawToken.trim()))
                .filter(t -> t.isUsableAt(now))
                .orElseThrow(InvalidResetTokenException::new);

        User user = token.getUser();
        tokenRepository.invalidateActive(user.getUserId(), now);
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        user.setTokenVersion(user.getTokenVersion() + 1);
        log.info("Password reset completed for userId={}", user.getUserId());
    }

    private static String generateToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String hash(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}