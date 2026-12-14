# Contributing to OpenDMR CPS

Thanks for helping. The CPS writes to radios people use on the air, so every change has to be tried with a radio
before it is reviewed. The firmware's [CONTRIBUTING.md](https://github.com/va3bpf/OpenDMR/blob/develop/CONTRIBUTING.md)
has the full rules; these are the ones for this repository.

## 1. Issues help most

A clear bug report, an idea or a description of a fix is usually worth more to us than a pull request, and we would
rather have a good issue than an AI-generated pull request.

- A new feature is agreed in an issue before anyone writes the code; a pull request for a feature nobody agreed on is
  closed.
- Something declined in a review stays out. Don't bring it back in another pull request; if you think it should be
  reconsidered, say why in an issue.

## 2. Only tested pull requests

- Open a pull request only when it was tried with a radio: read, change, write, read back, and check the result on the
  radio. Say in the description which radio and firmware you used, what you did and what you saw.
- A pull request that was not tried with a radio is closed. A change that needs firmware support comes with (or after)
  the firmware's pull request, tested together.
- Drafts are not reviewed, and a draft is closed automatically 7 days after it was opened. Open a new pull request
  when it is tested.
- Pull requests go to `develop`. `main` only takes the releases, merged by the maintainer; a pull request to `main`
  is closed automatically.

## 3. The change

- One feature or one fix per pull request, branched from the current `develop`.
- Texts on the page go into all the language files in `js/lang/`.
- Codeplug data written by an older version must keep loading.
- No code or data you may not share under this repository's licence ([LICENSE](LICENSE)).
