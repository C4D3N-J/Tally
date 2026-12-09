package app.tally.budget;

/** The smallest widget (1 x 1): a + that opens Tally's add window. Drawn by BalanceWidget. */
public class QuickAddWidget extends BalanceWidget {
    @Override
    int kind() { return ADD; }
}
