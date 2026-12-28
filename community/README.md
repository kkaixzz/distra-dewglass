# Community backgrounds

`backgrounds.json` is the list people see under **Community** in Dewglass. It looks like this:

```json
{ "backgrounds": [ { "name": "...", "author": "...", "colors": ["#101820"] } ] }
```

## Share yours

Make it in Dewglass, then tap **Share** under **My backgrounds**. GitHub opens with the text filled in. Only share what you made yourself or are allowed to share. Each background is looked at before it is added here.

## The format

A background is plain JSON. It is only read, never run. Words that are not listed here are refused, and 8000 characters is the most.

| Word | Meaning |
| --- | --- |
| `name` | Needed. 40 characters at most |
| `author` | Who made it. 32 characters at most |
| `type` | `scene` (normal), `image`, `gif` or `video` |
| `dim` | How much it is darkened or lightened for text, 0 to 0.95. Scenes never go below what text needs |
| `colors` | Scenes: 1 to 5 colors from top to bottom, like `#1b2a3c` |
| `glow` | Scenes: up to 4 soft lights with `x`, `y`, `size`, `color` and `strength` |
| `layers` | Scenes: up to 8 layers, drawn from back to front. At most 4 of them can move |
| `url` | Pictures, GIFs and videos: a full `https://` link |

Places go from 0 to 1: `x` from left to right, `y` from top to bottom.

### Layers

Every layer has a `kind`, and can have a `color` and an `opacity` from 0 to 1.

| `kind` | Moves | Also knows |
| --- | --- | --- |
| `stars` | yes | `amount`, `speed`, `height`, `seed` |
| `rain`, `snow`, `embers` | yes | `amount`, `speed`, `seed` |
| `fog` | yes | `y`, `height`, `speed`, `seed` |
| `moon` | no | `x`, `y`, `size` |
| `bats` | no | `amount`, `x`, `y`, `size`, `seed` |
| `hills`, `fence` | no | `height`, `seed` |
| `trees`, `graves` | no | `height`, `amount`, `seed` |
| `deadtree` | no | `height`, `x`, `seed` |

`amount` goes from 0 to 1, `speed` from 0 (still) to 3, `size` and `height` from 0.05 to 0.6. `seed` is a number from 0 to 9999: another number gives another shape.

### Example

```json
{
  "name": "Lake at night",
  "author": "You",
  "colors": ["#0b1220", "#1b2c40", "#101a26"],
  "glow": [{ "x": 0.7, "y": 0.2, "color": "#6d8296", "size": 0.45, "strength": 0.5 }],
  "layers": [
    { "kind": "stars", "amount": 0.4 },
    { "kind": "moon", "x": 0.7, "y": 0.2 },
    { "kind": "hills", "height": 0.3, "color": "#1c2a36" },
    { "kind": "fog", "y": 0.8, "opacity": 0.3 }
  ]
}
```

### Links

- Pictures: any picture link. `gif`: ends in `.gif` or `.webp`. `video`: ends in `.mp4`, `.m4v` or `.mov`
- Links from Discord are refused, because they stop working after a while
- The site of the link can see the internet address of everyone who loads it, so people have to tap before anything loads
