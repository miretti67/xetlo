#![no_std]
use soroban_sdk::{contract, contractimpl, symbol_short, Address, Env};

#[contract]
pub struct Deposits;

#[contractimpl]
impl Deposits {
    pub fn balance(env: Env, customer: Address) -> i128 {
        env.storage().persistent().get(&customer).unwrap_or(0)
    }

    pub fn deposit(env: Env, customer: Address, amount: i128) -> i128 {
        customer.require_auth();
        assert!(amount > 0);
        let total = Self::balance(env.clone(), customer.clone()).checked_add(amount).unwrap();
        env.storage().persistent().set(&customer, &total);
        #[allow(deprecated)]
        env.events().publish((symbol_short!("deposit"), customer), (amount, total));
        total
    }
}
