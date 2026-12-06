# Security

toimage runs in the browser and has no dependencies. It only makes network requests for the files you ask it to convert and the files an SVG refers to (images, CSS `url()` files, sprite files, web fonts), using the browser's normal CORS rules. Nothing is uploaded anywhere.

SVG markup you pass in is parsed as XML and drawn as an image, where scripts never run.

## Reporting a vulnerability

Please report security problems privately through [GitHub's private vulnerability reporting](https://github.com/ckgiri/toimage/security/advisories/new), not in a public issue. You will get a reply within a few days.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.x     | ✅        |
