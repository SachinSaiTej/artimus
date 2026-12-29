package shop.payments;

import jakarta.persistence.Entity;

@Entity
public class Payment {
    private Long id;

    public Long id() {
        return id;
    }
}
