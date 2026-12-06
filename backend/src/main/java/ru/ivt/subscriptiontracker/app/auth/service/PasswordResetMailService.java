package ru.ivt.subscriptiontracker.app.auth.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;

@Slf4j
@Service
public class PasswordResetMailService {

    private final JavaMailSender mailSender;
    private final String from;
    private final String frontendUrl;
    private final long ttlMinutes;

    public PasswordResetMailService(
            JavaMailSender mailSender,
            @Value("${mail.from}") String from,
            @Value("${app.frontend-url}") String frontendUrl,
            @Value("${password-reset.ttl-minutes:30}") long ttlMinutes
    ) {
        this.mailSender = mailSender;
        this.from = from;
        this.frontendUrl = frontendUrl.replaceAll("/+$", "");
        this.ttlMinutes = ttlMinutes;
    }

    @Async
    public void sendPasswordReset(String to, String token) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(to);
        message.setSubject("Сброс пароля — Трекер подписок");
        message.setText("""
                Вы запросили сброс пароля.

                Перейдите по ссылке, чтобы задать новый пароль:
                %s/reset-password?token=%s

                Ссылка действует %d минут и работает один раз.
                Если вы не запрашивали сброс, просто проигнорируйте это письмо.
                """.formatted(frontendUrl, token, ttlMinutes));
        try {
            mailSender.send(message);
        } catch (MailException e) {
            log.error("Failed to send password reset email: {}", e.getMessage());
        }
    }
}