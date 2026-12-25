use super::*;
use soroban_sdk::{testutils::{Address as _, Ledger}, vec};

#[test]
fn trade_win_lose_and_accounting() {
    let e = Env::default();
    e.mock_all_auths();
    let (admin, relayer, lp, t) = (Address::generate(&e), Address::generate(&e), Address::generate(&e), Address::generate(&e));
    let xlm = e.register_stellar_asset_contract_v2(admin.clone()).address();
    let mint = token::StellarAssetClient::new(&e, &xlm);
    let unit = 10_000_000i128;
    mint.mint(&lp, &(5_000 * unit));
    mint.mint(&t, &(1_000 * unit));
    let id = e.register(PipOrbit, (admin, xlm.clone(), relayer));
    let c = PipOrbitClient::new(&e, &id);
    let s = Symbol::new(&e, "EURUSD");
    c.set_market(&s, &100_000, &true);
    let mut now = 1000;
    let mut price = |p: i128| {
        now += 5;
        e.ledger().set_timestamp(now);
        c.set_prices(&vec![&e, (s.clone(), p, p)]);
    };
    c.add_liquidity(&lp, &(5_000 * unit));
    c.deposit(&t, &(1_000 * unit));
    for (exit, long, delta) in [(110_500_000i128, true, 1i128), (109_500_000, true, -1), (109_500_000, false, 1)] {
        price(110_000_000);
        let before = c.account(&t).0;
        let o = c.request_open(&t, &s, &long, &1, &10, &0, &false, &0, &0);
        assert!(!c.poke(&o), "must wait for a newer price");
        price(110_000_000);
        assert!(c.poke(&o));
        c.request_close(&o);
        price(exit);
        assert!(c.poke(&o));
        // 0.01 lot = 1000 EUR; 0.005 move = 5 XLM
        assert_eq!(c.account(&t).0 - before, delta * 5 * unit);
    }
    let a = c.account(&t);
    assert_eq!(a.0 + a.4, 6_000 * unit);
    assert_eq!(a.2.len(), 3);
}
