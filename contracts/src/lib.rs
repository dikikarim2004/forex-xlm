#![no_std]
//! PipOrbit: FX perpetual (quanto, settled in XLM). 1 XLM is treated as 1 USD of notional.
//! Prices are scaled 1e8, amounts are stroops (1e7), lots are in 0.01 units. Testnet prototype, unaudited.
use soroban_sdk::{contract, contractimpl, contracttype, symbol_short, token, Address, Env, IntoVal, Symbol, TryFromVal, Val, Vec};

const DEFAULT_MAX_AGE: u64 = 60;
const DEFAULT_MAX_LEV: i128 = 100;
const DEFAULT_LOCK: u64 = 3600;
const DEFAULT_MAX_OPEN: u32 = 60;
const DEFAULT_MAINTENANCE_BPS: i128 = 1000;
const DEFAULT_PROFIT_CAP_BPS: i128 = 10_000;
const DEFAULT_FEE_BPS: i128 = 10;
const DEFAULT_BORROW_FEE_BPS_PER_DAY: i128 = 5;

#[contracttype]
#[derive(Clone)]
pub struct Market { pub contract_size: i128, pub quote_usd: bool }
#[contracttype]
#[derive(Clone)]
pub struct Price { pub bid: i128, pub ask: i128, pub ts: u64 }
#[contracttype]
#[derive(Clone)]
pub struct Config {
    pub max_price_age_seconds: u64,
    pub max_leverage: i128,
    pub maintenance_margin_bps: i128,
    pub profit_cap_bps: i128,
    pub lp_lock_seconds: u64,
    pub fee_bps: i128,
    pub borrow_fee_bps_per_day: i128,
    pub max_open: u32,
}
#[contracttype]
#[derive(Clone)]
pub struct Position {
    pub id: u64, pub owner: Address, pub symbol: Symbol, pub long: bool, pub lots: i128, pub lev: i128,
    pub margin: i128, pub notional: i128, pub entry: i128, pub trigger: i128, pub above: bool,
    pub sl: i128, pub tp: i128, pub filled: bool, pub closing: bool, pub ts: u64, pub opened_at: u64,
    pub maintenance_margin_bps: i128, pub profit_cap_bps: i128, pub fee_bps: i128,
    pub borrow_fee_bps_per_day: i128,
}
#[contracttype]
#[derive(Clone)]
pub struct Closed { pub id: u64, pub symbol: Symbol, pub long: bool, pub lots: i128, pub exit: i128, pub pnl: i128, pub ts: u64 }
#[contracttype]
pub enum Key { Admin, Token, Relayer, Config, Next, Open, Pool, Reserved, Shares, Market(Symbol), Price(Symbol), Bal(Address), Lp(Address), LpUntil(Address), Pos(u64), Mine(Address), Hist(Address) }

fn get<T: TryFromVal<Env, Val>>(e: &Env, k: Key) -> Option<T> { e.storage().persistent().get(&k) }
fn put<T: IntoVal<Env, Val>>(e: &Env, k: Key, v: &T) {
    e.storage().persistent().set(&k, v);
    e.storage().persistent().extend_ttl(&k, 100_000, 500_000);
}
fn num(e: &Env, k: Key) -> i128 { get(e, k).unwrap_or(0) }
fn add(e: &Env, k: Key, d: i128) -> i128 {
    let k2: Val = k.into_val(e);
    let v: i128 = e.storage().persistent().get(&k2).unwrap_or(0) + d;
    assert!(v >= 0, "insufficient funds");
    e.storage().persistent().set(&k2, &v);
    e.storage().persistent().extend_ttl(&k2, 100_000, 500_000);
    v
}
fn auth_admin(e: &Env) { get::<Address>(e, Key::Admin).unwrap().require_auth(); }
fn coin(e: &Env) -> token::Client<'_> { token::Client::new(e, &get::<Address>(e, Key::Token).unwrap()) }
fn fresh(e: &Env, s: &Symbol) -> Option<Price> {
    let config: Config = get(e, Key::Config).unwrap();
    get::<Price>(e, Key::Price(s.clone())).filter(|p| e.ledger().timestamp() <= p.ts + config.max_price_age_seconds)
}
fn notional(m: &Market, lots: i128, price: i128) -> i128 {
    lots * m.contract_size * if m.quote_usd { price } else { 100_000_000 } / 1000
}
fn list(e: &Env, k: Key) -> Vec<u64> { get(e, k).unwrap_or(Vec::new(e)) }
fn remove(e: &Env, k: Key, owner_key: Key, id: u64) {
    for key in [k, owner_key] {
        let raw: Val = key.into_val(e);
        let mut v: Vec<u64> = e.storage().persistent().get(&raw).unwrap_or(Vec::new(e));
        if let Some(i) = v.first_index_of(id) { v.remove(i); }
        e.storage().persistent().set(&raw, &v);
    }
    e.storage().persistent().remove(&Key::Pos(id));
}

#[contract]
pub struct PipOrbit;

#[contractimpl]
impl PipOrbit {
    pub fn __constructor(e: Env, admin: Address, token: Address, relayer: Address) {
        put(&e, Key::Admin, &admin);
        put(&e, Key::Token, &token);
        put(&e, Key::Relayer, &relayer);
        put(&e, Key::Config, &Config {
            max_price_age_seconds: DEFAULT_MAX_AGE,
            max_leverage: DEFAULT_MAX_LEV,
            maintenance_margin_bps: DEFAULT_MAINTENANCE_BPS,
            profit_cap_bps: DEFAULT_PROFIT_CAP_BPS,
            lp_lock_seconds: DEFAULT_LOCK,
            fee_bps: DEFAULT_FEE_BPS,
            borrow_fee_bps_per_day: DEFAULT_BORROW_FEE_BPS_PER_DAY,
            max_open: DEFAULT_MAX_OPEN,
        });
    }
    pub fn get_config(e: Env) -> (u64, i128, i128, i128, u64, i128, i128, u32) {
        let c: Config = get(&e, Key::Config).unwrap();
        (c.max_price_age_seconds, c.max_leverage, c.maintenance_margin_bps, c.profit_cap_bps,
            c.lp_lock_seconds, c.fee_bps, c.borrow_fee_bps_per_day, c.max_open)
    }
    pub fn set_config(
        e: Env,
        max_price_age_seconds: u64,
        max_leverage: i128,
        maintenance_margin_bps: i128,
        profit_cap_bps: i128,
        lp_lock_seconds: u64,
        fee_bps: i128,
        borrow_fee_bps_per_day: i128,
        max_open: u32,
    ) {
        auth_admin(&e);
        assert!(max_price_age_seconds > 0 && max_price_age_seconds <= 600, "bad price age");
        assert!(max_leverage > 0 && max_leverage <= 100, "bad max leverage");
        assert!(maintenance_margin_bps > 0 && maintenance_margin_bps <= 10_000, "bad maintenance margin");
        assert!(profit_cap_bps > 0 && profit_cap_bps <= 10_000, "bad profit cap");
        assert!(lp_lock_seconds <= 31_536_000, "bad LP lock");
        assert!(fee_bps >= 0 && fee_bps <= 10_000, "bad application fee");
        assert!(borrow_fee_bps_per_day >= 0 && borrow_fee_bps_per_day <= 10_000, "bad borrow fee");
        assert!(max_open > 0 && max_open <= 500, "bad open limit");
        put(&e, Key::Config, &Config {
            max_price_age_seconds, max_leverage, maintenance_margin_bps, profit_cap_bps,
            lp_lock_seconds, fee_bps, borrow_fee_bps_per_day, max_open,
        });
    }
    pub fn set_market(e: Env, symbol: Symbol, contract_size: i128, quote_usd: bool) {
        auth_admin(&e);
        assert!(contract_size > 0);
        put(&e, Key::Market(symbol), &Market { contract_size, quote_usd });
    }
    /// (symbol, bid, ask) from the MT5 relayer, stamped with ledger time.
    pub fn set_prices(e: Env, prices: Vec<(Symbol, i128, i128)>) {
        get::<Address>(&e, Key::Relayer).unwrap().require_auth();
        e.storage().instance().extend_ttl(100_000, 500_000);
        let config: Config = get(&e, Key::Config).unwrap();
        put(&e, Key::Config, &config);
        for (s, bid, ask) in prices.iter() {
            assert!(bid > 0 && ask >= bid, "bad price");
            put(&e, Key::Price(s), &Price { bid, ask, ts: e.ledger().timestamp() });
        }
    }

    pub fn deposit(e: Env, who: Address, amount: i128) {
        who.require_auth();
        assert!(amount > 0);
        coin(&e).transfer(&who, &e.current_contract_address(), &amount);
        add(&e, Key::Bal(who), amount);
    }
    pub fn withdraw(e: Env, who: Address, amount: i128) {
        who.require_auth();
        assert!(amount > 0);
        add(&e, Key::Bal(who.clone()), -amount);
        coin(&e).transfer(&e.current_contract_address(), &who, &amount);
    }
    pub fn add_liquidity(e: Env, lp: Address, amount: i128) {
        lp.require_auth();
        assert!(amount >= 10_000_000, "minimum 1 XLM");
        let (pool, total) = (num(&e, Key::Pool), num(&e, Key::Shares));
        assert!(pool > 0 || total == 0, "pool depleted");
        let shares = if total == 0 { amount } else { amount * total / pool };
        assert!(shares > 0);
        coin(&e).transfer(&lp, &e.current_contract_address(), &amount);
        add(&e, Key::Pool, amount);
        add(&e, Key::Shares, shares);
        add(&e, Key::Lp(lp.clone()), shares);
        let config: Config = get(&e, Key::Config).unwrap();
        put(&e, Key::LpUntil(lp.clone()), &(e.ledger().timestamp() + config.lp_lock_seconds));
    }
    pub fn remove_liquidity(e: Env, lp: Address, shares: i128) {
        lp.require_auth();
        assert!(shares > 0);
        assert!(e.ledger().timestamp() >= get::<u64>(&e, Key::LpUntil(lp.clone())).unwrap_or(0), "locked");
        let amount = shares * num(&e, Key::Pool) / num(&e, Key::Shares);
        assert!(amount <= num(&e, Key::Pool) - num(&e, Key::Reserved), "liquidity reserved");
        add(&e, Key::Lp(lp.clone()), -shares);
        add(&e, Key::Shares, -shares);
        add(&e, Key::Pool, -amount);
        coin(&e).transfer(&e.current_contract_address(), &lp, &amount);
    }

    /// Records an order; a keeper fills it with a price published AFTER this ledger.
    pub fn request_open(e: Env, who: Address, symbol: Symbol, long: bool, lots: i128, lev: i128, trigger: i128, above: bool, sl: i128, tp: i128) -> u64 {
        who.require_auth();
        let config: Config = get(&e, Key::Config).unwrap();
        assert!(lots > 0 && lots <= 10_000 && lev > 0 && lev <= config.max_leverage && trigger >= 0 && sl >= 0 && tp >= 0, "bad order");
        let m: Market = get(&e, Key::Market(symbol.clone())).expect("unknown market");
        let p = fresh(&e, &symbol).expect("stale price");
        let n = notional(&m, lots, if trigger > 0 { trigger } else { p.ask });
        let margin = n / lev;
        let mut open = list(&e, Key::Open);
        assert!(open.len() < config.max_open, "too many open orders");
        add(&e, Key::Bal(who.clone()), -margin);
        let id = num(&e, Key::Next) as u64 + 1;
        add(&e, Key::Next, 1);
        put(&e, Key::Pos(id), &Position { id, owner: who.clone(), symbol, long, lots, lev, margin, notional: n, entry: 0, trigger, above, sl, tp, filled: false, closing: false, ts: e.ledger().timestamp(), opened_at: 0,
            maintenance_margin_bps: config.maintenance_margin_bps, profit_cap_bps: config.profit_cap_bps,
            fee_bps: config.fee_bps, borrow_fee_bps_per_day: config.borrow_fee_bps_per_day });
        open.push_back(id);
        put(&e, Key::Open, &open);
        let mut mine = list(&e, Key::Mine(who.clone()));
        mine.push_back(id);
        put(&e, Key::Mine(who), &mine);
        id
    }
    pub fn cancel(e: Env, id: u64) {
        let p: Position = get(&e, Key::Pos(id)).expect("not found");
        p.owner.require_auth();
        assert!(!p.filled, "already filled");
        add(&e, Key::Bal(p.owner.clone()), p.margin);
        remove(&e, Key::Open, Key::Mine(p.owner), id);
    }
    pub fn request_close(e: Env, id: u64) {
        let mut p: Position = get(&e, Key::Pos(id)).expect("not found");
        p.owner.require_auth();
        assert!(p.filled && !p.closing, "cannot close");
        p.closing = true;
        p.ts = e.ledger().timestamp();
        put(&e, Key::Pos(id), &p);
    }

    /// Permissionless: fills, closes, applies SL/TP or liquidates. Returns false if nothing to do.
    pub fn poke(e: Env, id: u64) -> bool {
        let Some(mut p) = get::<Position>(&e, Key::Pos(id)) else { return false };
        let Some(px) = fresh(&e, &p.symbol) else { return false };
        if !p.filled {
            let price = if p.long { px.ask } else { px.bid };
            let hit = p.trigger == 0 || (p.above && price >= p.trigger) || (!p.above && price <= p.trigger);
            if px.ts <= p.ts || !hit { return false; }
            let m: Market = get(&e, Key::Market(p.symbol.clone())).unwrap();
            let n = notional(&m, p.lots, price);
            let margin = n / p.lev;
            // Not enough trader balance or free liquidity: refund the order.
            if num(&e, Key::Bal(p.owner.clone())) + p.margin < margin || num(&e, Key::Pool) - num(&e, Key::Reserved) < margin {
                add(&e, Key::Bal(p.owner.clone()), p.margin);
                remove(&e, Key::Open, Key::Mine(p.owner), id);
                return true;
            }
            add(&e, Key::Bal(p.owner.clone()), p.margin - margin);
            add(&e, Key::Reserved, margin); // max profit = 100% of margin
            p.margin = margin;
            p.notional = n;
            p.entry = price;
            p.opened_at = e.ledger().timestamp();
            p.filled = true;
            put(&e, Key::Pos(id), &p);
            return true;
        }
        let exit = if p.long { px.bid } else { px.ask };
        let pnl = p.notional * (exit - p.entry) / p.entry * if p.long { 1 } else { -1 };
        let stop = p.sl > 0 && if p.long { exit <= p.sl } else { exit >= p.sl };
        let take = p.tp > 0 && if p.long { exit >= p.tp } else { exit <= p.tp };
        let liquidate = p.margin + pnl <= p.margin * p.maintenance_margin_bps / 10_000;
        if !((p.closing && px.ts > p.ts) || stop || take || liquidate || pnl >= p.margin) { return false; }
        let gross_payout = (p.margin + pnl).clamp(0, p.margin + p.margin * p.profit_cap_bps / 10_000);
        let elapsed = e.ledger().timestamp().saturating_sub(p.opened_at) as i128;
        let borrow_fee = (p.notional / 10_000 * p.borrow_fee_bps_per_day * elapsed / 86_400).min(gross_payout);
        let positive_profit = (gross_payout - borrow_fee - p.margin).max(0);
        let app_fee = (positive_profit * p.fee_bps / 10_000).min(gross_payout - borrow_fee);
        let payout = gross_payout - borrow_fee - app_fee;
        add(&e, Key::Bal(p.owner.clone()), payout);
        add(&e, Key::Pool, p.margin - gross_payout + borrow_fee);
        if app_fee > 0 {
            coin(&e).transfer(&e.current_contract_address(), &get::<Address>(&e, Key::Admin).unwrap(), &app_fee);
        }
        add(&e, Key::Reserved, -p.margin);
        let mut h: Vec<Closed> = get(&e, Key::Hist(p.owner.clone())).unwrap_or(Vec::new(&e));
        h.push_front(Closed { id, symbol: p.symbol.clone(), long: p.long, lots: p.lots, exit, pnl: payout - p.margin, ts: e.ledger().timestamp() });
        if h.len() > 20 { h.pop_back(); }
        put(&e, Key::Hist(p.owner.clone()), &h);
        remove(&e, Key::Open, Key::Mine(p.owner), id);
        true
    }

    pub fn account(e: Env, who: Address) -> (i128, Vec<Position>, Vec<Closed>, i128, i128, i128) {
        let mut v = Vec::new(&e);
        for id in list(&e, Key::Mine(who.clone())).iter() { if let Some(p) = get(&e, Key::Pos(id)) { v.push_back(p); } }
        (num(&e, Key::Bal(who.clone())), v, get(&e, Key::Hist(who.clone())).unwrap_or(Vec::new(&e)), num(&e, Key::Lp(who)), num(&e, Key::Pool), num(&e, Key::Shares))
    }
    pub fn open_ids(e: Env) -> Vec<u64> { list(&e, Key::Open) }
    pub fn market_snapshot(e: Env, symbol: Symbol) -> (i128, i128, i128, i128, i128) {
        let mut long = 0i128;
        let mut short = 0i128;
        for id in list(&e, Key::Open).iter() {
            if let Some(p) = get::<Position>(&e, Key::Pos(id)) {
                if p.filled && p.symbol == symbol {
                    if p.long { long += p.notional; } else { short += p.notional; }
                }
            }
        }
        let pool = num(&e, Key::Pool);
        let reserved = num(&e, Key::Reserved);
        (pool, reserved, num(&e, Key::Shares), long, short)
    }
    pub fn version(_e: Env) -> Symbol { symbol_short!("v2") }
}

#[cfg(test)]
mod test;
