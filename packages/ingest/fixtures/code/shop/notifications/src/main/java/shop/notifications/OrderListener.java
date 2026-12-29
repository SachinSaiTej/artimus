package shop.notifications;

import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

@SpringBootApplication
public class OrderListener {
    private final JavaMailSender mail;

    public OrderListener(JavaMailSender mail) {
        this.mail = mail;
    }

    @KafkaListener(topics = "order-placed", groupId = "notifications")
    public void onOrder(String order) {
        SimpleMailMessage message = new SimpleMailMessage();
        message.setText(order);
        mail.send(message);
    }
}
