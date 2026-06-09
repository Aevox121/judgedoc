# inbox/ — 待评审文档收件箱

把准备评审的文档丢进本目录,然后:

```
/review-doc inbox/<文档名> [文档类型]
```

约定:

- 支持 Markdown(`.md`)和 Word(`.docx`),可选 Figma 链接由 SKILL 内部处理
- 文档类型可省略,默认取当前团队的 `default_doc_type`
- 本目录下的文档**不进 git**(项目私有 / 可能很大),仅本 `README.md` 被跟踪
- 输入与输出解耦:评审结果写 `.review/`(运行时)→ 归档到 `.reviews/{时间戳}/`;inbox 里的源文档跑完可自行保留或清理

> 这是约定俗成的落点,不是强制——`/review-doc` 接受任意路径,文档放别处传全路径也能跑。
