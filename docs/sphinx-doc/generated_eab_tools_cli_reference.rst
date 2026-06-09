.. _eab_commandline_interface:

EAB Commandline Interface
=========================

Auto-generated from Excel on 2026-06-09 14:55:29

.. contents:: Table of Contents
   :local:
   :depth: 2

compress (Legaxy) [Both]
------------------------

Compress/decompress assets

.. code-block:: console

   eab_tools.exe  compress

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-a, --compress-lib``
     - choice[zlib|zopfli]
     - zlib
     - 
     - Compression library
   * - ``-l, --compress-level``
     - IntRange(0-9)
     - 6
     - 
     - Compression level (0=none 9=max)
   * - ``-o, --output-dir``
     - path
     - �
     - 
     - Output directory
   * - ``-n, --name``
     - string
     - �
     - 
     - Set output file name
   * - ``-v, --validate``
     - flag
     - �
     - 
     - Validate the compressed files
   * - ``-d, --decompress``
     - flag
     - �
     - 
     - Decompress if input files are validated
   * - ``-i, --inputs``
     - string
     - �
     - **REQUIRED**
     - List of asset files separated by semicolon
   * - ``-p, --pad-64``
     - flag
     - �
     - 
     - Align input file size to 64-byte boundary

bin2c (Legaxy) [Both]
---------------------

Convert binary to C array

.. code-block:: console

   eab_tools.exe  bin2c

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input-file``
     - path(exists)
     - �
     - **REQUIRED**
     - Input binary file
   * - ``-o, --output-dir``
     - path(dir)
     - �
     - **REQUIRED**
     - Output folder
   * - ``-f, --notation``
     - choice[decimal|hexa]
     - decimal
     - 
     - Number notation
   * - ``-t, --type``
     - choice[byte|word|long]
     - �
     - 
     - Data type per element
   * - ``-e, --endian``
     - choice[little|big]
     - �
     - 
     - Byte order
   * - ``-n, --num-per-line``
     - IntRange(1-9999)
     - 80
     - 
     - Number of elements per line
   * - ``-a, --array-name``
     - string
     - �
     - 
     - C array name

font_info (Legaxy) [Both]
-------------------------

Read font information

.. code-block:: console

   eab_tools.exe  font_info

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input-font``
     - path(exists)
     - �
     - 
     - Input font file (TTF/OTF)
   * - ``-o, --output-dir``
     - path
     - �
     - 
     - Output folder
   * - ``-j, --json``
     - flag
     - �
     - 
     - Output in JSON format

img_cvt for BT82X [BT82X]
-------------------------

Convert images

.. code-block:: console

   eab_tools.exe  82ximg_cvt

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input image file
   * - ``-o, --output-dir``
     - path
     - �
     - **REQUIRED**
     - Output folder
   * - ``-n, --output-name``
     - string
     - �
     - 
     - Asset name (no extension)
   * - ``-f, --format``
     - string
     - �
     - **REQUIRED**
     - Bitmap format (e.g. RGB565 ARGB4 L8 ARGB8 ASTC_4X4...)
   * - ``-d, --dither-algo``
     - DitherAlgoType
     - FLOYD_STEINBERG
     - 
     - Dithering algorithm
   * - ``-e, --astc-effort``
     - choice[exhaustive|thorough|medium|fast|fastest]
     - fastest
     - 
     - ASTC encoding effort level
   * - ``-a, --astc-params``
     - string
     - �
     - 
     - Additional ASTC encoder parameters
   * - ``-x, --astcenc-path``
     - path
     - astcenc.exe
     - 
     - Path to astcenc.exe
   * - ``-m, --multi-cell-height``
     - int
     - -1
     - 
     - Height of multi-cell bitmap (ASTC only)
   * - ``-r, --alpha-area``
     - string
     - �
     - 
     - LA format: alpha area as left,top,right,bottom
   * - ``-l, --alpha-value``
     - int
     - 100
     - 
     - LA format: alpha value
   * - ``-g, --gen-app``
     - choice[FT4222|MPSSE]
     - �
     - 
     - Generate sample application

img_cvt for Previous EVE chip [Pre-BT82X]
-----------------------------------------

Convert images

.. code-block:: console

   eab_tools.exe  pre82ximg_cvt

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input image file
   * - ``-o, --output-dir``
     - path
     - �
     - **REQUIRED**
     - Output folder
   * - ``-n, --output-name``
     - string
     - �
     - 
     - Asset name (no extension)
   * - ``-f, --format``
     - string
     - �
     - **REQUIRED**
     - Bitmap format
   * - ``-d, --dither-algo``
     - DitherAlgoType
     - FLOYD_STEINBERG
     - 
     - Dithering algorithm
   * - ``-e, --astc-effort``
     - choice[exhaustive|thorough|medium|fast|fastest]
     - fastest
     - 
     - ASTC encoding effort level
   * - ``-a, --astc-params``
     - string
     - �
     - 
     - Additional ASTC encoder parameters
   * - ``-x, --astcenc-path``
     - path
     - astcenc.exe
     - 
     - Path to astcenc.exe
   * - ``-m, --multi-cell-height``
     - int
     - -1
     - 
     - Height of multi-cell bitmap (ASTC only)
   * - ``-g, --gen-app``
     - flag
     - �
     - 
     - Generate sample application

img_val for BT82X [BT82X]
-------------------------

Validate image compatibility

.. code-block:: console

   eab_tools.exe  82ximg_val

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input image file
   * - ``-o, --output-dir``
     - path
     - �
     - 
     - Output folder
   * - ``-c, --optimize``
     - flag
     - �
     - 
     - Optimize image before validation

img_val for Previous EVE chip [Pre-BT82X]
-----------------------------------------

.. code-block:: console

   eab_tools.exe  pre82ximg_val

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input image file
   * - ``-o, --output-dir``
     - path
     - �
     - 
     - Output folder
   * - ``-e, --eve-chip``
     - string
     - BT81X
     - 
     - Target EVE chip (BT81X / BT88X / FT8XX)
   * - ``-c, --optimize``
     - flag
     - �
     - 
     - Optimize image before validation
   * - ``-r, --resize``
     - flag
     - �
     - 
     - Resize image if needed (only with -c)

font for BT82X [BT82X]
----------------------

Convert EVE fonts

.. code-block:: console

   eab_tools.exe  82xfont

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-f, --font-struct``
     - choice[legacy|ext1|ext2]
     - legacy
     - 
     - Font structure
   * - ``-i, --infile``
     - path
     - �
     - 
     - Input font file
   * - ``-r, --input-range``
     - string
     - �
     - 
     - Input character range,e.g. U+0000-U+007F
   * - ``-u, --utf8-file``
     - path
     - �
     - 
     - UTF-8 file with characters to convert
   * - ``-o, --output-dir``
     - path
     - �
     - 
     - Output directory
   * - ``-s, --point-size``
     - int
     - 25
     - 
     - Font point size
   * - ``-D, --dpi``
     - int
     - 72
     - 
     - DPI setting
   * - ``-l, --first-character``
     - int
     - 1
     - 
     - First character code point
   * - ``-d, --address``
     - int
     - 0
     - 
     - Start RAM address
   * - ``-m, --symbol``
     - flag
     - �
     - 
     - Use symbol font encoding
   * - ``-B, --flag-bin``
     - flag
     - �
     - 
     - Binary output flag
   * - ``-W, --flag-cjk``
     - flag
     - �
     - 
     - Flag for CJK fonts
   * - ``-R, --relocate``
     - flag
     - �
     - 
     - Relocate font (relocatable binary)
   * - ``-S, --add-space``
     - flag
     - False
     - 
     - Assign space character to code point 0x20
   * - ``-p, --gen-preview``
     - flag
     - �
     - 
     - Generate preview image
   * - ``-g, --gen-source``
     - string
     - �
     - 
     - Generate sample source for FT4222 or MPSSE
   * - ``-E, --bitmap-format``
     - string
     - L4
     - 
     - Bitmap format: L1,L2,L4,L8 (or combo for legacy)
   * - ``-b, --astc-block``
     - string
     - auto
     - 
     - ASTC block footprint (ext1/ext2 only)
   * - ``-e, --astc-effort``
     - choice[thorough|exhaustive|medium|fast|fastest]
     - fast
     - 
     - ASTC encoding effort (ext1/ext2 only)
   * - ``-K, --extended-kerning``
     - flag
     - �
     - 
     - Enable extended kerning (ext2 only)
   * - ``-L, --ordinal-mode``
     - flag
     - �
     - 
     - Ordinal (index-based) mode (ext1/ext2 only)
   * - ``-x, --astc-path``
     - path
     - �
     - 
     - Path to astcenc encoder (ext1/ext2 only)

font for Previous EVE chip [Pre-BT82X]
--------------------------------------

.. code-block:: console

   eab_tools.exe  pre82xfont

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-f, --font-struct``
     - choice[legacy|ext]
     - legacy
     - 
     - Font structure
   * - ``-i, --infile``
     - path(exists)
     - �
     - 
     - Input font file
   * - ``-u, --utf8-file``
     - path
     - �
     - 
     - UTF-8 file with characters to convert
   * - ``-r, --input-ranges``
     - string
     - �
     - 
     - Character range,e.g. U+0000-U+007F
   * - ``-o, --output-dir``
     - path
     - �
     - 
     - Output directory
   * - ``-s, --point-size``
     - int
     - 20
     - 
     - Font point size
   * - ``-D, --dpi``
     - int
     - 72
     - 
     - DPI setting
   * - ``-l, --first-character``
     - int
     - 1
     - 
     - First character code point
   * - ``-d, --address``
     - int
     - 0
     - 
     - Font RAM address
   * - ``-c, --command``
     - choice[setfont|setfont2]
     - setfont2
     - 
     - Coprocessor command to use
   * - ``-m, --symbol``
     - flag
     - �
     - 
     - Use symbol font encoding
   * - ``-E, --bitmap-format``
     - string
     - L4
     - 
     - Bitmap format: L1,L2,L4,L8,ASTC
   * - ``-S, --add-space``
     - flag
     - False
     - 
     - Fix space character at code point 0x20
   * - ``-N, --bt817-escape-line-feed``
     - flag
     - �
     - 
     - Escape line feed character for BT817
   * - ``-p, --gen-preview``
     - flag
     - �
     - 
     - Generate preview image
   * - ``-g, --gen-source``
     - flag
     - �
     - 
     - Generate source file
   * - ``-b, --astc-block``
     - string
     - auto
     - 
     - ASTC block footprint (ext only)
   * - ``-e, --astc-effort``
     - choice[thorough|exhaustive|medium|fast|fastest]
     - fast
     - 
     - ASTC encoding effort (ext only)
   * - ``-x, --astc-encoder``
     - path
     - astcenc.exe
     - 
     - Path to ASTC encoder (ext only)
   * - ``-L, --ordinal-mode``
     - flag
     - �
     - 
     - Ordinal (index-based) mode (ext only)
   * - ``-R, --ram-address``
     - flag
     - �
     - 
     - Use RAM address mode (ext only)

animation for BT82X [BT82X]
---------------------------

Convert GIF animation

.. code-block:: console

   eab_tools.exe  82xanimation

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``(arg), gif_file``
     - path(exists)
     - �
     - **REQUIRED**
     - Input GIF animation file
   * - ``-o, --output-folder``
     - path
     - �
     - **REQUIRED**
     - Output folder path
   * - ``-n, --output-name``
     - string
     - output
     - 
     - Asset name (no extension)
   * - ``-e, --astc-effort``
     - choice[thorough|exhaustive|medium|fast|fastest]
     - fastest
     - 
     - ASTC encoding effort
   * - ``-f, --astc-block``
     - choice
     - 8x8
     - 
     - ASTC block footprint
   * - ``-t, --tile-size``
     - string
     - auto
     - 
     - Tile size: not apply,auto,or e.g. 3x4
   * - ``-x, --astcenc``
     - path
     - �
     - 
     - Path to astcenc.exe
   * - ``-v, --address-value``
     - int
     - 0
     - 
     - Memory address value (must be multiple of 4)
   * - ``-r, --reloc``
     - flag
     - �
     - 
     - Enable relocation
   * - ``-g, --gen-source``
     - choice[FT4222|MPSSE]
     - �
     - 
     - Generate source file for FT4222 or MPSSE

animation for Previous EVE chip [Pre-BT82X]
-------------------------------------------

.. code-block:: console

   eab_tools.exe  pre82xanimation

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``(arg), gif_file``
     - path(exists)
     - �
     - **REQUIRED**
     - Input GIF animation file
   * - ``-o, --output-folder``
     - path(exists)
     - �
     - **REQUIRED**
     - Output folder
   * - ``-n, --output-name``
     - string
     - output
     - 
     - Asset name (no extension)
   * - ``-e, --astc-effort``
     - choice[thorough|exhaustive|medium|fast|fastest]
     - fastest
     - 
     - ASTC encoding effort
   * - ``-f, --astc-block``
     - choice
     - 8x8
     - 
     - ASTC block footprint
   * - ``-t, --tile-size``
     - string
     - auto
     - 
     - Tile size: not apply,auto,or e.g. 2x2
   * - ``-x, --astc-encode``
     - path(exists)
     - astcenc.exe
     - 
     - Path to ASTC encoder
   * - ``-a, --memory-type``
     - choice[FLASH|RAM_G]
     - FLASH
     - 
     - Memory device type
   * - ``-v, --address-value``
     - int
     - 0
     - 
     - Address value (must be multiple of 64)
   * - ``-g, --gen-app``
     - flag
     - False
     - 
     - Generate sample application

flash_gen for BT82X [BT82X]
---------------------------

Build flash image

.. code-block:: console

   eab_tools.exe  82xflash_gen

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``(arg), input_files``
     - path (multiple)
     - �
     - 
     - Input asset files (positional; multiple allowed)
   * - ``-o, --output-dir``
     - path
     - �
     - **REQUIRED**
     - Output folder
   * - ``-n, --output-name``
     - string
     - flash
     - 
     - Output flash image name
   * - ``-b, --blob``
     - path
     - �
     - 
     - Blob file path
   * - ``-d, --gen-edf``
     - flag
     - �
     - 
     - Generate EDF block
   * - ``-k, --no-align``
     - flag
     - �
     - 
     - Disable automatic alignment
   * - ``-I, --input-list``
     - path
     - �
     - 
     - Text file listing all input asset files
   * - ``-g, --gen-source``
     - string
     - FT4222
     - 
     - Generator source: FT4222 or MPSSE

flash_gen for Previous EVE chip [Pre-BT82X]
-------------------------------------------

.. code-block:: console

   eab_tools.exe  pre82xflash_gen

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``(arg), input_files``
     - path (multiple)
     - �
     - 
     - Input asset files (positional; multiple allowed)
   * - ``-o, --output-dir``
     - path
     - �
     - **REQUIRED**
     - Output folder
   * - ``-n, --output-name``
     - string
     - flash
     - 
     - Output flash image name
   * - ``-b, --blob``
     - path
     - �
     - 
     - Blob file path
   * - ``-d, --gen-edf``
     - flag
     - �
     - 
     - Generate EDF block
   * - ``-k, --no-align``
     - flag
     - �
     - 
     - Disable automatic alignment
   * - ``-I, --input-list``
     - path
     - �
     - 
     - Text file listing all input asset files

flash_prog for BT82X [BT82X]
----------------------------

Program SPI flash

.. code-block:: console

   eab_tools.exe  82xflash_prog

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``--module``
     - choice[FT4222|MPSSE]
     - FT4222
     - 
     - SPI programmer module
   * - ``--frequency``
     - int
     - 12
     - 
     - SPI clock frequency in MHz (1-30)
   * - ``--detect``
     - choice[all|safe]
     - �
     - 
     - Detect flash chip (safe = no write)
   * - ``--check-type``
     - flag
     - �
     - 
     - Check flash chip type (NOR / NAND)
   * - ``--erase``
     - flag
     - �
     - 
     - Erase entire flash chip
   * - ``--update``
     - path(exists)
     - �
     - 
     - Update file to flash (erase then write)
   * - ``--update-verify``
     - path(exists)
     - �
     - 
     - Update flash then verify
   * - ``--program``
     - path(exists)
     - �
     - 
     - Program file onto factory-state flash
   * - ``--verify``
     - path(exists)
     - �
     - 
     - Compare flash content with file
   * - ``--read``
     - path
     - �
     - 
     - Dump flash content to file
   * - ``--readinfo``
     - flag
     - �
     - 
     - Retrieve flash chip information
   * - ``--readsfdp``
     - flag
     - �
     - 
     - Read SFDP block
   * - ``--tx``
     - string
     - �
     - 
     - Send raw flash command
   * - ``--rx``
     - int
     - 1
     - 
     - Expected response length for --tx command
   * - ``--write-nand``
     - path(exists)
     - �
     - 
     - Write file to NAND flash
   * - ``--scan-nand``
     - flag
     - �
     - 
     - Scan NAND flash for bad blocks
   * - ``--sanitize-nand``
     - flag
     - �
     - 
     - Sanitize NAND flash bad blocks
   * - ``--map-nand``
     - int int
     - �
     - 
     - Map bad block to good block
   * - ``--offset``
     - int
     - �
     - 
     - Start offset address
   * - ``--length``
     - string
     - �
     - 
     - Read length (4096-byte aligned or end)
   * - ``--verbose``
     - flag
     - False
     - 
     - Print additional messages

flash_prog for Previous EVE chip [Pre-BT82X]
--------------------------------------------

.. code-block:: console

   eab_tools.exe  pre82xflash_prog

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``--module``
     - choice[FT4222|MPSSE]
     - FT4222
     - 
     - SPI programmer module
   * - ``--frequency``
     - int
     - 12
     - 
     - SPI clock frequency in MHz (1-30)
   * - ``-c, --chip``
     - choice[BT815/6|BT817/8]
     - BT815/6
     - 
     - Target EVE chip generation
   * - ``--detect``
     - choice[all|safe]
     - �
     - 
     - Detect flash chip (safe = no write)
   * - ``--erase``
     - flag
     - �
     - 
     - Erase entire flash chip
   * - ``--newblob``
     - path(exists)
     - �
     - 
     - Write blob file into flash
   * - ``--update``
     - path(exists)
     - �
     - 
     - Write file to flash (erase then write)
   * - ``--update-verify``
     - path(exists)
     - �
     - 
     - Write file to flash and verify
   * - ``--program``
     - path(exists)
     - �
     - 
     - Program file to factory-state flash
   * - ``--read``
     - path
     - �
     - 
     - Dump flash content to file
   * - ``--verify``
     - path(exists)
     - �
     - 
     - Verify flash content against file
   * - ``--readinfo``
     - flag
     - �
     - 
     - Read flash chip information
   * - ``--readsfdp``
     - flag
     - �
     - 
     - Read SFDP block
   * - ``--tx``
     - string
     - �
     - 
     - Send raw flash command
   * - ``--rx``
     - int
     - 1
     - 
     - Expected response length for --tx command
   * - ``--offset``
     - int
     - �
     - 
     - Start offset address
   * - ``--length``
     - string
     - �
     - 
     - Read length (4096-byte aligned or end)
   * - ``--chip-id``
     - flag
     - �
     - 
     - Read chip ID

disassembler for BT82X [BT82X]
------------------------------

Disassemble EVE commands

.. code-block:: console

   eab_tools.exe  82xdisassembler

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input binary file to disassemble
   * - ``-o, --output-dir``
     - path
     - �
     - **REQUIRED**
     - Output folder
   * - ``-d, --detail``
     - flag
     - �
     - 
     - Enable detailed output format

disassembler for Previous EVE chip [Pre-BT82X]
----------------------------------------------

.. code-block:: console

   eab_tools.exe  pre82xdisassembler

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input-file``
     - path(exists)
     - �
     - **REQUIRED**
     - Input binary file to disassemble
   * - ``-o, --output-dir``
     - path
     - �
     - **REQUIRED**
     - Output folder
   * - ``-c, --chip``
     - string
     - BT81X
     - 
     - Target EVE chip (BT81X / BT88X / FT8XX)
   * - ``-d, --detail``
     - flag
     - �
     - 
     - Enable detailed output format

video for BT82X [BT82X]
-----------------------

Convert video

.. code-block:: console

   eab_tools.exe  82xvideo

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input video file
   * - ``-o, --output-dir``
     - path
     - �
     - **REQUIRED**
     - Output folder
   * - ``-r, --resolution``
     - string
     - 1920:1200
     - 
     - Output resolution as width:height
   * - ``-t, --frame-rate``
     - float
     - 0
     - 
     - Frame rate in fps (0 = keep original)
   * - ``-a, --avg-bitrate``
     - string
     - �
     - 
     - Average bit rate
   * - ``-m, --max-bitrate``
     - string
     - �
     - 
     - Maximum bit rate
   * - ``-b, --buffer-size``
     - string
     - �
     - 
     - Video buffer size
   * - ``-f, --audio-format``
     - choice
     - 3
     - 
     - Audio format (0=LINEAR 1=ULAW 2=ADPCM 3=S16 4=S16S)
   * - ``-s, --sample-rate``
     - int
     - �
     - 
     - Audio sample rate
   * - ``-c, --channel``
     - choice[mix|left|right]
     - �
     - 
     - Audio channel selection
   * - ``-p, --ffmpeg-options``
     - string
     - �
     - 
     - Additional FFMPEG command-line options
   * - ``-g, --gen-app``
     - choice[FT4222|MPSSE]
     - �
     - 
     - Generate sample project

video for Previous EVE chip [Pre-BT82X]
---------------------------------------

.. code-block:: console

   eab_tools.exe  pre82xvideo

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input video file
   * - ``-o, --output-dir``
     - path(exists)
     - �
     - **REQUIRED**
     - Output folder
   * - ``-r, --resolution``
     - string
     - 800:480
     - 
     - Output scale as width:height
   * - ``-t, --frame-rate``
     - float
     - 0
     - 
     - Frame rate in fps (0 = keep original)
   * - ``-p, --ffmpeg-options``
     - string
     - �
     - 
     - Additional FFMPEG command-line options
   * - ``-a, --avg-bitrate``
     - string
     - �
     - 
     - Average bit rate
   * - ``-m, --max-bitrate``
     - string
     - �
     - 
     - Maximum bit rate
   * - ``-b, --buffer-size``
     - string
     - �
     - 
     - Video buffer size
   * - ``-s, --sample-rate``
     - choice
     - �
     - 
     - Audio sample rate
   * - ``-g, --gen-src``
     - flag
     - �
     - 
     - Generate sample project

audio for BT82X [BT82X]
-----------------------

Convert audio

.. code-block:: console

   eab_tools.exe  82xaudio

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --infile``
     - path(exists)
     - �
     - **REQUIRED**
     - Input audio file
   * - ``-o, --outfolder``
     - path
     - �
     - **REQUIRED**
     - Output folder
   * - ``-s, --sample-rate``
     - int
     - 0
     - 
     - Output sample rate (0 = keep original)
   * - ``-c, --container``
     - choice[wav|raw]
     - wav
     - 
     - Output container format
   * - ``-m, --channel``
     - choice[mix|left|right]
     - mix
     - 
     - Audio channel selection
   * - ``-r, --remove-list-chunk``
     - flag
     - �
     - 
     - Remove LIST chunk from WAV output
   * - ``-p, --ffmpeg-options``
     - string
     - �
     - 
     - Additional FFMPEG command-line options
   * - ``-g, --gen-src``
     - choice[FT4222|MPSSE]
     - �
     - 
     - Generate sample application

audio for Previous EVE chip [Pre-BT82X]
---------------------------------------

.. code-block:: console

   eab_tools.exe  pre82xaudio

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input audio file
   * - ``-o, --output``
     - path
     - �
     - **REQUIRED**
     - Output folder
   * - ``-s, --sample-rate``
     - choice
     - �
     - **REQUIRED**
     - Audio sample rate (must match valid rates)
   * - ``-w, --writehdr``
     - flag
     - �
     - 
     - Write header (output .mov) � not suitable for EVE
   * - ``-p, --ffmpeg-options``
     - string
     - �
     - 
     - Additional FFMPEG command-line options
   * - ``-g, --gen-app``
     - flag
     - �
     - 
     - Generate sample application

raw_viewer for BT82X [BT82X]
----------------------------

View RAW image

.. code-block:: console

   eab_tools.exe  82xraw_viewer

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input raw image file
   * - ``-l, --palette``
     - path(exists)
     - �
     - 
     - LUT/palette file for Paletted formats
   * - ``-f, --bitmap-format``
     - string
     - �
     - **REQUIRED**
     - Target bitmap format
   * - ``-s, --bitmap-size``
     - string
     - �
     - **REQUIRED**
     - Bitmap size as WxH (e.g. 320x240)
   * - ``-o, --output-dir``
     - path
     - �
     - 
     - Output directory

font_encode for BT82X [BT82X]
-----------------------------

Encode text by font map

.. code-block:: console

   eab_tools.exe  82xfont_encode

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - string
     - �
     - **REQUIRED**
     - Text string or path to UTF-8 text file
   * - ``-j, --json``
     - path(exists)
     - �
     - **REQUIRED**
     - JSON config file from font conversion
   * - ``-u, --unknown-text``
     - string
     - �
     - 
     - Replacement text for unknown characters (max 16 chars)
   * - ``-o, --output-dir``
     - path
     - �
     - 
     - Output folder

jpeg_optimize for Previous EVE chip [Pre-BT82X]
-----------------------------------------------

Optimize JPEG

.. code-block:: console

   eab_tools.exe  pre82xjpeg_optimize

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input JPEG file
   * - ``-o, --output-dir``
     - path
     - �
     - 
     - Output folder
   * - ``-l, --gray``
     - flag
     - �
     - 
     - Convert image to grayscale
   * - ``-p, --print-console``
     - flag
     - �
     - 
     - Print output to stdout instead of saving

fwtouch for Previous EVE chip [Pre-BT82X]
-----------------------------------------

Customize touch firmware

.. code-block:: console

   eab_tools.exe  pre82xfwtouch

.. list-table::
   :header-rows: 1
   :widths: 28 18 12 12 30

   * - Flag
     - Type
     - Default
     - Required
     - Description
   * - ``-i, --input``
     - path(exists)
     - �
     - **REQUIRED**
     - Input touch firmware file
   * - ``-o, --output``
     - path
     - �
     - **REQUIRED**
     - Output folder
   * - ``-c, --eve-chip``
     - string
     - BT81X
     - 
     - Target EVE chip (BT81X / BT88X / FT8XX)

