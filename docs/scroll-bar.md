# A scroll bar made my QR code unreadable

I wanted a QR code in the corner of a web page that still works after somebody takes a screenshot and sends it in a chat. It should be small, because nobody wants a big black square on their app.

So I used 2 pixels for each square of the code. That makes it 66 pixels wide.

![A web app with a small square code in the bottom right corner](images/app.png)

Chat apps can make pictures smaller, so I tested the code at half the size. It worked. Then I tested a longer page, and it failed every time.

The only difference was the scroll bar.

## 15 is an odd number

At half the size, two pixels become one. A square of 2 pixels becomes exactly 1 pixel, and it stays black or white. That is as small as it can get, but it is enough.

It only works if the square starts at an even pixel. If it starts at an odd one, each new pixel is made of half a square and half of the next one. Where one is black and the other is white, you get grey.

In Chrome on Windows, my scroll bar was 15 pixels wide. It pushed the code to the left by an odd number of pixels.

![The same code at half the size, enlarged. On the left it is 15 pixels from the edge and mostly grey. On the right it is 16 pixels from the edge and clear.](images/half-size.png)

This is the same code on the same page. On the right, I moved it by one pixel.

## Some numbers

I put codes into a picture of 1920 × 1080 full of text, changed the picture, and tried to read them. Each cell is 10 different codes:

| Size of a square | From the right edge | JPEG, quality 60 | 1280 pixels wide | Half the size |
|---|---|---|---|---|
| 1 pixel | 0 | 10 of 10 | 0 | 0 |
| 1 pixel | 15 | 10 of 10 | 0 | 0 |
| 2 pixels | 0 | 10 of 10 | 10 of 10 | 10 of 10 |
| 2 pixels | 15 | 10 of 10 | 10 of 10 | **0** |
| 3 pixels | 0 | 10 of 10 | 10 of 10 | 10 of 10 |
| 3 pixels | 15 | 10 of 10 | 10 of 10 | 10 of 10 |

(The smaller pictures were also saved as JPEG with quality 60.)

Two things surprised me. JPEG was never the problem, and even squares of a single pixel survived it. And 3 pixels would have solved everything, but then the code is 99 pixels wide instead of 66.

## The fix

Measure how far the code really is from the edge, and fill up to a whole square:

```js
// The canvas has "position: fixed; right: 0". For a screen at 100 %.
const square = 2;
const gap = Math.round(innerWidth - canvas.getBoundingClientRect().right);
canvas.style.right = `${(square - (gap % square)) % square}px`;
```

With a scroll bar of 15 pixels, this moves the code by 1 pixel. Do the same for the bottom edge. Set `right` back to 0 and measure again when the window changes (the `resize` event) or a scroll bar appears (a `ResizeObserver` on the `<html>` element).

On other screens, count in real pixels: multiply by `devicePixelRatio`, and round the size of a square to a whole number. At 125 %, a square of 2 CSS pixels would be 2.5 real pixels, and its edges get blurry.

## Why I wanted this

I wanted to make one small part of the day easier for developers: finding out what a screenshot shows.

A screenshot that says "this is broken" leaves out the version, the page and the size of the window. So I made [screenshot-origin](https://github.com/Aadi071/screenshot-origin). Preview builds show the code, and this reads it:

```
$ npx screenshot-origin read bug.png

Commit   a1b2c3d4e5   (24 Dec 2026, "Fix invoice total")
Page     /orders/:id
Window   1440 x 900
Open     https://github.com/acme/shop/tree/a1b2c3d4e5

This commit is 14 behind main
```

It is a plugin for Vite, or a plain script for other setups. Nothing is sent anywhere, and a production build has no code in it unless you ask for it.

I put the code on 50 public websites in my own browser and took 200 screenshots. I made each one smaller and saved it as JPEG in three ways, and all 600 pictures could be read.

That only imitates what chat apps do. I haven't tested real ones yet. If you have five minutes, you can [try one app and tell me what happened](https://github.com/Aadi071/screenshot-origin/issues/27). Pictures that could not be read help too.

## What it can't do

- The corner has to be in the picture. If people crop their screenshots, you can show a code in more than one corner.
- When a picture gets much smaller than half, the code is lost.
- Photos of a screen don't work.
- Anyone with the picture can read the code. The page is only a pattern, such as `/orders/:id`, but a name such as `/customers/asha` stays unless you add a rule for it.
- It doesn't collect console errors. Tools with a report button, such as Marker.io, do that and more. This is for the screenshots that arrive in a chat anyway.
