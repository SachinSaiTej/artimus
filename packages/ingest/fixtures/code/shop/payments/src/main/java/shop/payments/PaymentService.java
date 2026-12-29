package shop.payments;

import org.springframework.stereotype.Service;

public interface PaymentService {
    Payment charge(Payment payment);
}

@Service
class DefaultPaymentService implements PaymentService {
    private final PaymentRepository payments;

    DefaultPaymentService(PaymentRepository payments) {
        this.payments = payments;
    }

    @Override
    public Payment charge(Payment payment) {
        payments.findById(payment.id()).ifPresent(p -> { throw new IllegalStateException("already paid"); });
        return payments.save(payment);
    }
}
