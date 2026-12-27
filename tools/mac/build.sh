#!/bin/zsh
# Builds "Squat Duel.app" and "Squat-Duel-Mac.dmg" into dist/. Needs a Mac with Apple's command line tools.
# It is signed without an Apple account, so a Mac asks once before it opens the app.
set -e
cd "${0:A:h}/../.."
version=$(sed -n 's/.*"version": "\(.*\)".*/\1/p' package.json)
out=dist app="dist/disk/Squat Duel.app"
rm -rf $out; mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/game/tools"

build(){ swiftc -O -target $1-apple-macos13 tools/mac/SquatDuel.swift -o $out/$1; }
build arm64 & arm=$!; build x86_64 & intel=$!
wait $arm; wait $intel
lipo -create $out/arm64 $out/x86_64 -output "$app/Contents/MacOS/Squat Duel"; rm $out/arm64 $out/x86_64

cp -R index.html sw.js src vendor voice assets LICENSE NOTICE "$app/Contents/Resources/game/"
cp tools/serve.pl "$app/Contents/Resources/game/tools/"
find "$app" -name .DS_Store -delete

mkdir $out/icon.iconset
for size in 16 32 128 256 512; do
  sips -z $size $size tools/mac/icon.png --out $out/icon.iconset/icon_${size}x$size.png >/dev/null
  sips -z $((size * 2)) $((size * 2)) tools/mac/icon.png --out $out/icon.iconset/icon_${size}x$size@2x.png >/dev/null
done
iconutil -c icns $out/icon.iconset -o "$app/Contents/Resources/icon.icns"; rm -r $out/icon.iconset

cat > "$app/Contents/Info.plist" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Squat Duel</string>
  <key>CFBundleIdentifier</key><string>io.github.vladsh18.squat-duel</string>
  <key>CFBundleExecutable</key><string>Squat Duel</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.games</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
XML
xattr -cr "$app"; codesign --force --sign - "$app"; codesign --verify --deep --strict "$app"
ln -s /Applications $out/disk/Applications
hdiutil create -quiet -volname "Squat Duel" -srcfolder $out/disk -format UDZO -ov $out/Squat-Duel-Mac.dmg
echo "$out/Squat-Duel-Mac.dmg $(du -h $out/Squat-Duel-Mac.dmg | cut -f1), version $version"
