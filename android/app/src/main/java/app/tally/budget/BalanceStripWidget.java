package app.tally.budget;

/** The small widget (2 x 1): your balance, and a + to add a transaction. Drawn by BalanceWidget. */
public class BalanceStripWidget extends BalanceWidget {
    @Override
    int kind() { return STRIP; }
}
