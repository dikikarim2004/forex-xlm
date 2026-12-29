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
    let id = e.register(PipOrbit, (admin.clone(), xlm.clone(), relayer));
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
    let mut total_app_fees = 0i128;
    for (exit, long, delta) in [(110_500_000i128, true, 1i128), (109_500_000, true, -1), (109_500_000, false, 1)] {
        price(110_000_000);
        let before = c.account(&t).0;
        let o = c.request_open(&t, &s, &long, &1, &10, &0, &false, &0, &0);
        assert!(!c.poke(&o), "must wait for a newer price");
        price(110_000_000);
        assert!(c.poke(&o));
        let opened = c.account(&t).1.first().unwrap();
        let (notional, margin, opened_at) = (opened.notional, opened.margin, opened.opened_at);
        c.request_close(&o);
        price(exit);
        assert!(c.poke(&o));
        let close_time = c.account(&t).2.first().unwrap().ts;
        let gross_payout = margin + delta * 5 * unit;
        let borrow_fee = (notional / 10_000 * 5 * (close_time - opened_at) as i128 / 86_400).min(gross_payout);
        let app_fee = ((gross_payout - borrow_fee - margin).max(0) * 10 / 10_000)
            .min(gross_payout - borrow_fee);
        total_app_fees += app_fee;
        // 0.01 lot = 1000 EUR; 0.005 move = 5 XLM
        assert_eq!(c.account(&t).0 - before, gross_payout - borrow_fee - app_fee - margin);
    }
    let a = c.account(&t);
    assert_eq!(a.0 + a.4, 6_000 * unit - total_app_fees);
    assert_eq!(a.2.len(), 3);
    assert_eq!(token::Client::new(&e, &xlm).balance(&admin), total_app_fees);
}

#[test]
fn configurable_leverage_and_market_snapshot_reflect_open_positions() {
    let e = Env::default();
    e.mock_all_auths();
    let (admin, relayer, lp, trader) = (
        Address::generate(&e),
        Address::generate(&e),
        Address::generate(&e),
        Address::generate(&e),
    );
    let xlm = e.register_stellar_asset_contract_v2(admin.clone()).address();
    let token = token::StellarAssetClient::new(&e, &xlm);
    let unit = 10_000_000i128;
    token.mint(&lp, &(5_000 * unit));
    token.mint(&trader, &(100 * unit));

    let id = e.register(PipOrbit, (admin.clone(), xlm, relayer));
    let c = PipOrbitClient::new(&e, &id);
    let symbol = Symbol::new(&e, "EURUSD");
    c.set_market(&symbol, &100_000, &true);
    c.set_config(&60, &100, &1000, &10_000, &3600, &10, &5, &60);
    c.add_liquidity(&lp, &(5_000 * unit));
    c.deposit(&trader, &(100 * unit));
    e.ledger().set_timestamp(1_000);
    c.set_prices(&vec![&e, (symbol.clone(), 110_000_000, 110_000_000)]);
    let order = c.request_open(&trader, &symbol, &true, &1, &100, &0, &false, &0, &0);
    e.ledger().set_timestamp(1_005);
    c.set_prices(&vec![&e, (symbol.clone(), 110_000_000, 110_000_000)]);
    assert!(c.poke(&order));
    let short = c.request_open(&trader, &symbol, &false, &1, &100, &0, &false, &0, &0);
    e.ledger().set_timestamp(1_010);
    c.set_prices(&vec![&e, (symbol.clone(), 110_000_000, 110_000_000)]);
    assert!(c.poke(&short));

    let snapshot = c.market_snapshot(&symbol);
    assert_eq!(snapshot.0, 5_000 * unit);
    assert_eq!(snapshot.1, 22 * unit);
    assert_eq!(snapshot.2, 5_000 * unit);
    assert_eq!(snapshot.3, 1_100 * unit);
    assert_eq!(snapshot.4, 1_100 * unit);
    assert_eq!(c.get_config().1, 100);
}

#[test]
fn daily_borrow_fee_is_paid_to_the_lp_pool() {
    let e = Env::default();
    e.mock_all_auths();
    let (admin, relayer, lp, trader) = (
        Address::generate(&e),
        Address::generate(&e),
        Address::generate(&e),
        Address::generate(&e),
    );
    let xlm = e.register_stellar_asset_contract_v2(admin.clone()).address();
    let token = token::StellarAssetClient::new(&e, &xlm);
    let unit = 10_000_000i128;
    token.mint(&lp, &(5_000 * unit));
    token.mint(&trader, &(1_000 * unit));

    let id = e.register(PipOrbit, (admin, xlm, relayer));
    let c = PipOrbitClient::new(&e, &id);
    let symbol = Symbol::new(&e, "EURUSD");
    c.set_market(&symbol, &100_000, &true);
    c.set_config(&60, &100, &1000, &10_000, &3600, &10, &100, &60);
    c.add_liquidity(&lp, &(5_000 * unit));
    c.deposit(&trader, &(1_000 * unit));
    e.ledger().set_timestamp(1_000);
    c.set_prices(&vec![&e, (symbol.clone(), 110_000_000, 110_000_000)]);
    let order = c.request_open(&trader, &symbol, &true, &1, &10, &0, &false, &0, &0);
    e.ledger().set_timestamp(1_005);
    c.set_prices(&vec![&e, (symbol.clone(), 110_000_000, 110_000_000)]);
    assert!(c.poke(&order));
    let opened = c.account(&trader).1.first().unwrap();
    let (notional, margin, opened_at) = (opened.notional, opened.margin, opened.opened_at);
    c.request_close(&order);
    e.ledger().set_timestamp(87_405);
    c.set_prices(&vec![&e, (symbol, 110_000_000, 110_000_000)]);
    assert!(c.poke(&order));

    let history = c.account(&trader).2.first().unwrap();
    let borrow_fee = (notional / 10_000 * 100 * (history.ts - opened_at) as i128 / 86_400).min(margin);
    assert_eq!(c.account(&trader).0, 1_000 * unit - borrow_fee);
    assert_eq!(c.account(&trader).4, 5_000 * unit + borrow_fee);
    assert_eq!(history.pnl, -borrow_fee);
}

#[test]
fn trader_and_lp_can_withdraw_their_available_balances() {
    let e = Env::default();
    e.mock_all_auths();
    let (admin, relayer, lp, trader) = (
        Address::generate(&e),
        Address::generate(&e),
        Address::generate(&e),
        Address::generate(&e),
    );
    let xlm = e.register_stellar_asset_contract_v2(admin.clone()).address();
    let token = token::StellarAssetClient::new(&e, &xlm);
    let unit = 10_000_000i128;
    let lp_amount = 200 * unit;
    let trader_deposit = 100 * unit;
    token.mint(&lp, &lp_amount);
    token.mint(&trader, &trader_deposit);

    let id = e.register(PipOrbit, (admin, xlm.clone(), relayer));
    let c = PipOrbitClient::new(&e, &id);
    c.add_liquidity(&lp, &lp_amount);
    c.deposit(&trader, &trader_deposit);

    c.withdraw(&trader, &(25 * unit));
    assert_eq!(c.account(&trader).0, 75 * unit);
    assert_eq!(token::Client::new(&e, &xlm).balance(&trader), 25 * unit);

    e.ledger().set_timestamp(3_601);
    c.remove_liquidity(&lp, &c.account(&lp).3);
    assert_eq!(c.account(&lp).3, 0);
    assert_eq!(c.account(&lp).4, 0);
    assert_eq!(token::Client::new(&e, &xlm).balance(&lp), lp_amount);
}
