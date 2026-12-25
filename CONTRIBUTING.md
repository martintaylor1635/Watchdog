# Contributing

Thank you for helping with Watchdog. This page covers how to set up, what a
change needs, and how to submit it. [Development](docs/development.md) explains
how to run the parts and make common changes, and
[Architecture](docs/architecture.md) explains how they fit together.

## Report a problem

Search the existing issues first. A useful report contains:

- what you did, what you expected, and what happened;
- the version or commit, your operating system, and whether you use the GPU;
- the camera's make and stream settings, if the problem is about a camera;
- the relevant lines of `docker compose logs app`.

**Remove passwords, addresses and pictures of people before you post.** If you
found a security problem, contact the maintainer privately instead of opening a
public issue.

For anything larger than a small fix, describe the idea in an issue before you
write code. That saves you work if it does not fit.

## Set up

Install [uv](https://docs.astral.sh/uv/) and Node 26. uv downloads the right
Python version by itself.

```shell
cd frontend
npm ci
cd ../backend
uv sync
uv run pre-commit install
```

This environment has no PyTorch or YOLO, and needs no GPU or camera. It is enough
for every check and test. The last command makes Git run the linters before each
commit.

## Checks

Every change has to pass these. In `backend`:

| Command | Checks |
| --- | --- |
| `uv run ruff check --fix . ../deploy` | Lint rules and import order |
| `uv run ruff format . ../deploy` | Formatting |
| `uv run flake8 . ../deploy` | PEP 8 and complexity |
| `uv run mypy` | Types, in strict mode |
| `uv run pytest` | Tests, in under a minute |

In `frontend`:

| Command | Checks |
| --- | --- |
| `npm run lint` | ESLint; warnings count as errors |
| `npm run format` | Prettier formatting |
| `npm test` | Tests |
| `npm run build` | Types and the production bundle |

The commit hook runs the linters and mypy, but not the tests. GitHub Actions runs
everything for pull requests and for `main`.

The tests use no real models, streams or broker. If you change detection,
capture, MQTT or Docker files, also try the demo cameras and say so in the pull
request:

```shell
docker compose -f compose.yaml -f compose.identity.yaml --profile demo up --build
```

This also starts a [local WSO2 server](docs/authentication.md#local-development-with-wso2)
to sign in with. Use it to try changes to the login too.

## Code style

Write code that the next person understands without asking you.

- Python follows PEP 8 with lines of up to 79 characters.
- Names say what a thing is for. Functions do one job, with a complexity of at
  most 8.
- Public modules, classes and functions have a docstring.
- Comments explain why, not what.
- Do not add options, layers or code that nothing uses yet.
- Fix a linter's complaint rather than silencing it. If you must use `noqa`, name
  the rule, and say why unless it is obvious.
- Keep to the [threading rules](docs/architecture.md#threads). Tests do not
  reliably catch mistakes there.

## Tests

- A bug fix needs a test that fails without it.
- A new feature needs tests for what users or other parts rely on.
- Test through public interfaces, not private helpers.
- Extend an existing test before you add a file.

## Documentation

Update the documentation in the same change if you alter a setting, the API, the
MQTT format, or something users see. Write in plain British English for the
reader of that page.

Add what users will notice to `Unreleased` in the [changelog](CHANGELOG.md).

## Submit a change

1. Create a branch from `main`.
2. Keep each commit to one logical change. Start its message with a short summary
   in the imperative, such as "Retry cameras after a crash", and explain the
   reason in the body.
3. Do not mix refactoring with a change in behaviour in one commit.
4. Run the checks.
5. Open a pull request that says what changes for users, why, and how you tested
   it. Add before and after pictures if it changes the web app, and retake
   the [pictures in the documentation](docs/development.md#pictures-in-the-documentation).

Never commit camera addresses, passwords, `.env` files, model files, or footage of
real people.

## Licences

Watchdog uses Ultralytics YOLO, which is licensed under AGPL-3.0. Only add code,
models, or sample footage whose licence allows it to be distributed with that, and
name the source.
