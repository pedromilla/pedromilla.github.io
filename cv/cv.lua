-- Build the CV from the `cv` metadata (cv/cv.yml) in the language given by `cv-lang` (es|en).
-- Used by the HTML pages (Quarto) and by scripts/build_cv_pdf.py (Pandoc to Typst).
-- The CV goes where the page has a `::: {#cv}` div, or at the end of the document.

local stringify = pandoc.utils.stringify
local ptype = pandoc.utils.type

local lang = "es"

-- A value is one text for both languages or a map {es, en}.
local function pick(value)
  if ptype(value) == "table" and value[lang] ~= nil then
    return value[lang]
  end
  return value
end

local function inlines(value)
  value = pick(value)
  local t = ptype(value)
  if t == "Inlines" then
    return value
  elseif t == "Blocks" then
    return pandoc.utils.blocks_to_inlines(value)
  end
  return pandoc.Inlines(stringify(value))
end

-- In HTML a class styles the block; in Typst the inlines are wrapped in #text(..)[..].
local function styled(content, class, is_html, typst_args)
  if is_html then
    return pandoc.Div(pandoc.Para(content), pandoc.Attr("", { class }))
  end
  local out = pandoc.Inlines({ pandoc.RawInline("typst", "#text(" .. typst_args .. ")[") })
  out:extend(content)
  out:insert(pandoc.RawInline("typst", "]"))
  return pandoc.Para(out)
end

local function joined(list, sep)
  local out = pandoc.Inlines({})
  for i, item in ipairs(list) do
    if i > 1 then
      out:insert(pandoc.Str(sep))
    end
    out:extend(inlines(item))
  end
  return out
end

local function entry(e, is_html)
  local blocks = pandoc.Blocks({})
  local meta = pandoc.Inlines({})
  if e.org then
    meta:extend(inlines(e.org))
  end
  if e.when then
    if #meta > 0 then
      meta:insert(pandoc.Str(" · "))
    end
    meta:extend(inlines(e.when))
  end
  blocks:insert(pandoc.Header(3, inlines(e.role)))
  if #meta > 0 then
    blocks:insert(styled(meta, "cv-meta", is_html, 'fill: rgb("#46595A")'))
  end
  if e.bullets then
    local items = {}
    for _, b in ipairs(e.bullets) do
      table.insert(items, { pandoc.Plain(inlines(b)) })
    end
    blocks:insert(pandoc.BulletList(items))
  end
  return pandoc.Div(blocks, pandoc.Attr("", { "cv-entry" }))
end

local function build(cv, is_html)
  local blocks = pandoc.Blocks({})
  if not is_html then
    blocks:insert(pandoc.Header(1, inlines(cv.name)))
  end
  blocks:insert(styled(inlines(cv.headline), "cv-headline", is_html, 'size: 11pt, fill: rgb("#0E4A4C")'))
  blocks:insert(styled(joined(cv.contact, " · "), "cv-contact", is_html, 'fill: rgb("#46595A")'))
  for _, s in ipairs(cv.sections) do
    blocks:insert(pandoc.Header(2, inlines(s.title)))
    if s.text then
      blocks:insert(pandoc.Para(inlines(s.text)))
    end
    if s.entries then
      for _, e in ipairs(s.entries) do
        blocks:insert(entry(e, is_html))
      end
    end
    if s.items then
      local items = {}
      for _, it in ipairs(s.items) do
        table.insert(items, { pandoc.Plain(inlines(it)) })
      end
      blocks:insert(pandoc.BulletList(items))
    end
  end
  return blocks
end

function Pandoc(doc)
  local cv = doc.meta.cv
  if cv == nil then
    return doc
  end
  if doc.meta["cv-lang"] then
    lang = stringify(doc.meta["cv-lang"])
  end
  local is_html = FORMAT:match("html") ~= nil
  local content = build(cv, is_html)
  local placed = false
  local out = pandoc.Blocks({})
  for _, b in ipairs(doc.blocks) do
    if b.t == "Div" and b.identifier == "cv" then
      out:extend(content)
      placed = true
    else
      out:insert(b)
    end
  end
  if not placed then
    out:extend(content)
  end
  doc.blocks = out
  return doc
end
