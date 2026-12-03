# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

lmk-feedback 只有一个 skill（`skills/lmk-feedback/SKILL.md`），用来给 cc-plugins 里的插件（包括它自己）开反馈 PR。

- skill 的 frontmatter 必须保留 `disable-model-invocation: true`
- skill 正文里认命令的地方（开头的授权句、排除本次调用）同时认裸名 `/lmk-feedback` 和全名 `/lmk-feedback:lmk-feedback`
