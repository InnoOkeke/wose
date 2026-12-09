import { AccountRole, address, Address, Instruction } from '@solana/kit'

// SPL Token and Token-2022 share these instruction layouts.
const REVOKE = 5
const CLOSE_ACCOUNT = 9

// Removes the delegate approved on a token account, so nobody else can move its tokens.
export function revokeInstruction(program: string, account: string, owner: Address): Instruction {
  return {
    programAddress: address(program),
    accounts: [
      { address: address(account), role: AccountRole.WRITABLE },
      { address: owner, role: AccountRole.READONLY_SIGNER },
    ],
    data: new Uint8Array([REVOKE]),
  }
}

// Closes an empty token account and returns its rent to the owner.
export function closeInstruction(program: string, account: string, owner: Address): Instruction {
  return {
    programAddress: address(program),
    accounts: [
      { address: address(account), role: AccountRole.WRITABLE },
      { address: owner, role: AccountRole.WRITABLE },
      { address: owner, role: AccountRole.READONLY_SIGNER },
    ],
    data: new Uint8Array([CLOSE_ACCOUNT]),
  }
}

// Accounts closed per transaction. Keeps each transaction well under the size limit.
export const CLOSE_BATCH = 15
