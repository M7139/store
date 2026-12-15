package com.ga.store.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * Handles application emails including verification,
 * password recovery and order status notifications.
 * Emails are submitted for background delivery only after
 * the current database transaction commits successfully.
 */
@Service
public class EmailService {

    private final EmailDeliveryService emailDeliveryService;

    @Value("${spring.mail.username}")
    private String fromEmail;

    @Value("${app.backend-base-url:http://localhost:9091}")
    private String backendBaseUrl;

    @Value("${app.frontend-base-url:http://localhost:9091}")
    private String frontendBaseUrl;

    public EmailService(
            EmailDeliveryService emailDeliveryService) {

        this.emailDeliveryService = emailDeliveryService;
    }

    /**
     * Sends an account verification email after the current
     * database transaction commits.
     *
     * @param toEmail recipient email
     * @param verificationToken verification token
     */
    public void sendVerificationEmail(
            String toEmail,
            String verificationToken) {

        String verificationLink =
                backendBaseUrl.replaceAll("/+$", "")
                        + "/api/auth/verify-email?token="
                        + URLEncoder.encode(verificationToken, StandardCharsets.UTF_8);

        sendAccountEmail(toEmail, "Verify your email for Sedar Soaps", "Welcome to Sedar Soaps",
                "Confirm your email address to finish setting up your account.",
                "Verify my email", verificationLink,
                "If you didn’t create a Sedar Soaps account, you can ignore this email.");
    }

    /**
     * Sends a password reset email after the current
     * database transaction commits.
     * The reset link points to the frontend password reset page.
     *
     * @param toEmail recipient email
     * @param resetToken password reset token
     */
    public void sendPasswordResetEmail(
            String toEmail,
            String resetToken) {

        String resetLink =
                frontendBaseUrl.replaceAll("/+$", "")
                        + "/reset-password?token="
                        + URLEncoder.encode(resetToken, StandardCharsets.UTF_8);

        sendAccountEmail(toEmail, "Reset your Sedar Soaps password", "Reset your password",
                "Use the button below to choose a new password. This link expires in 1 hour.",
                "Reset my password", resetLink,
                "If you didn’t request a reset, you can ignore this email. Your password will stay the same.");
    }

    private void sendAccountEmail(String recipient, String subject, String heading, String intro,
                                  String action, String link, String note) {
        String plainText = "Sedar Soaps\n\n" + heading + "\n\n" + intro + "\n\n"
                + action + ": " + link + "\n\n" + note;
        String safeLink = HtmlUtils.htmlEscape(link);
        String html = """
                <!doctype html>
                <html lang="en">
                <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
                <body style="margin:0;background:#f3f1e8;color:#26372e;font-family:Arial,sans-serif">
                  <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="background:#f3f1e8">
                    <tr><td align="center" style="padding:24px 12px">
                      <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffdf8;border:1px solid #dfe3d5;border-radius:12px">
                        <tr><td style="padding:24px 28px;background:#315548;color:#fffdf8;border-radius:11px 11px 0 0;font-family:Georgia,serif;font-size:26px">Sedar Soaps</td></tr>
                        <tr><td style="padding:28px">
                          <h1 style="margin:0 0 14px;font-family:Georgia,serif;font-size:32px;line-height:1.2;font-weight:normal">%s</h1>
                          <p style="margin:0 0 24px;font-size:16px;line-height:1.6">%s</p>
                          <table role="presentation" cellspacing="0" cellpadding="0"><tr>
                            <td bgcolor="#315548" style="border-radius:6px"><a href="%s" style="display:inline-block;padding:14px 20px;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold">%s</a></td>
                          </tr></table>
                          <p style="margin:24px 0 8px;color:#4e6155;font-size:13px;line-height:1.5">If the button doesn’t work, use this link:</p>
                          <a href="%s" style="color:#315548;font-size:13px;word-break:break-all">%s</a>
                        </td></tr>
                        <tr><td style="padding:18px 28px;border-top:1px solid #dfe3d5;color:#4e6155;font-size:13px;line-height:1.6">%s</td></tr>
                      </table>
                    </td></tr>
                  </table>
                </body>
                </html>
                """.formatted(heading, HtmlUtils.htmlEscape(intro), safeLink, action, safeLink, safeLink, note);

        TransactionActions.afterCommit(() ->
                emailDeliveryService.sendAccountEmail(fromEmail, recipient, subject, plainText, html));
    }

    /**
     * Sends an order confirmation email after the current
     * database transaction commits.
     *
     * @param toEmail customer email
     * @param orderId order ID
     */
    public void sendOrderConfirmedEmail(
            String toEmail,
            Long orderId) {

        SimpleMailMessage message =
                new SimpleMailMessage();

        message.setFrom(fromEmail);
        message.setTo(toEmail);

        message.setSubject(
                "Order Confirmed - #" + orderId
        );

        message.setText(
                "Your order #" + orderId
                        + " has been confirmed.\n\n"
                        + "We will begin preparing your order soon.\n\n"
                        + "Thank you for shopping with us!"
        );

        TransactionActions.afterCommit(() ->
                emailDeliveryService.send(message)
        );
    }

    /**
     * Sends an order cancellation email after the current
     * database transaction commits.
     *
     * @param toEmail customer email
     * @param orderId order ID
     */
    public void sendOrderCancelledEmail(
            String toEmail,
            Long orderId) {

        SimpleMailMessage message =
                new SimpleMailMessage();

        message.setFrom(fromEmail);
        message.setTo(toEmail);

        message.setSubject(
                "Order Cancelled - #" + orderId
        );

        message.setText(
                "Your order #" + orderId
                        + " has been cancelled.\n\n"
                        + "The products have been returned to stock."
        );

        TransactionActions.afterCommit(() ->
                emailDeliveryService.send(message)
        );
    }

    /**
     * Sends an order delivery email after the current
     * database transaction commits.
     *
     * @param toEmail customer email
     * @param orderId order ID
     */
    public void sendOrderDeliveredEmail(
            String toEmail,
            Long orderId) {

        SimpleMailMessage message =
                new SimpleMailMessage();

        message.setFrom(fromEmail);
        message.setTo(toEmail);

        message.setSubject(
                "Order Delivered - #" + orderId
        );

        message.setText(
                "Your order #" + orderId
                        + " has been delivered.\n\n"
                        + "Thank you for shopping with us!"
        );

        TransactionActions.afterCommit(() ->
                emailDeliveryService.send(message)
        );
    }
}
