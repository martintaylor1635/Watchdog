"""Who may use Watchdog once the provider has said who they are."""

from collections.abc import Iterable
from datetime import UTC, datetime
from uuid import uuid4

from watchdog_app.auth.authenticator import User
from watchdog_app.domain import Account, Role
from watchdog_app.inputs import (
    InvalidInputError,
    parse_account,
    parse_account_changes,
)
from watchdog_app.service import NotFoundError
from watchdog_app.storage import Storage


class Accounts:
    """The administrators from the settings and the people they added.

    An account that was added by email belongs to the first person who uses
    Watchdog with that address. From then on only their user ID counts, so
    access does not pass to somebody who is given the address later.

    Nor does it pass back: someone who was removed has to sign in again before
    their address counts, as it may belong to somebody else by now.
    """

    def __init__(
        self,
        storage: Storage,
        admin_emails: Iterable[str],
        admin_ids: Iterable[str],
    ) -> None:
        self._storage = storage
        self.admin_emails = frozenset(admin_emails)
        self.admin_ids = frozenset(admin_ids)
        self._accounts = {a.id: a for a in storage.accounts()}
        self._removed_at = storage.removals()

    def all(self) -> list[Account]:
        """Return the added accounts, without the configured ones."""
        return list(self._accounts.values())

    def role_of(self, user: User) -> Role | None:
        """Return what a user may do now; None if they have no access."""
        if user.id in self.admin_ids or user.email in self.admin_emails:
            return Role.ADMIN
        account = self._claimed_account(user)
        return account.role if account else None

    def record_login(self, user: User) -> None:
        """Note the name of the user on their account, if they have one."""
        account = self._claimed_account(user)
        if account:
            self._save(account.model_copy(update={"name": user.name}))

    def create(self, data: object) -> Account:
        """Give someone access."""
        account_input = parse_account(data)
        for account in self._accounts.values():
            if account_input.email and account.email == account_input.email:
                raise InvalidInputError({"email": "Already has access."})
            if (
                account_input.user_id
                and account.user_id == account_input.user_id
            ):
                raise InvalidInputError({"user_id": "Already has access."})
        account = Account(id=uuid4().hex, **account_input.model_dump())
        self._save(account)
        return account

    def update(self, account_id: str, patch: object) -> Account:
        """Change an account's role, also for sessions that are open."""
        stored = self._account(account_id)
        changes = parse_account_changes(patch)
        account = stored.model_copy(update={"role": changes.role})
        self._save(account)
        return account

    def delete(self, account_id: str) -> None:
        """Take away someone's access, also from sessions that are open."""
        account = self._account(account_id)
        if account.user_id is not None:
            removed_at = datetime.now(UTC)
            self._storage.save_removal(account.user_id, removed_at)
            self._removed_at[account.user_id] = removed_at
        self._storage.delete_account(account_id)
        del self._accounts[account_id]

    def _claimed_account(self, user: User) -> Account | None:
        """Return the user's account, after tying an invitation to them."""
        email = self._current_email(user)
        own = invited = None
        for account in self._accounts.values():
            if account.user_id == user.id:
                own = account
            elif account.user_id is None and account.email == email:
                invited = account
        if invited is None:
            return own
        if own is None:
            claimed = invited.model_copy(
                update={"user_id": user.id, "name": user.name}
            )
        else:
            # Someone added twice has one account, so that removing it takes
            # all their access away.
            self.delete(invited.id)
            claimed = own.model_copy(update={"email": invited.email})
        self._save(claimed)
        return claimed

    def _current_email(self, user: User) -> str | None:
        """Return the user's address, unless they were removed since."""
        removed_at = self._removed_at.get(user.id)
        if removed_at is not None and user.vouched_at <= removed_at:
            return None
        return user.email

    def _account(self, account_id: str) -> Account:
        try:
            return self._accounts[account_id]
        except KeyError:
            raise NotFoundError(f"No user {account_id}.") from None

    def _save(self, account: Account) -> None:
        if self._accounts.get(account.id) != account:
            self._storage.save_account(account)
            self._accounts[account.id] = account
