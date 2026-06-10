.. _eab_commandline_interface:

EAB Commandline Interface
=========================

Auto-generated from Excel on 2026-06-10 16:42:45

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
     - Select compressor library
   * - ``-l, --compress-level``
     - IntRange(0-9)
     - 6
     - 
     - Compression level from 0 to 9 [0<=x<=9]
   * - ``-o, --output-dir``
     - path
     - —
     - 
     - Specify the output folder path. Optional when validating only
   * - ``-n, --name``
     - string
     - —
     - 
     - Set output file name
   * - ``-v, --validate``
     - flag
     - —
     - 
     - Validate the compressed files
   * - ``-d, --decompress``
     - flag
     - —
     - 
     - Decompress if input files are validated
   * - ``-i, --inputs``
     - string
     - —
     - **REQUIRED**
     - List of asset files separated by semicolon [required]
   * - ``-p, --pad-64``
     - flag
     - —
     - 
     - Align input file size to 64-byte boundary
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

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
     - —
     - **REQUIRED**
     - Path to the input binary file. [required]
   * - ``-o, --output-dir``
     - path(dir)
     - —
     - **REQUIRED**
     - Output folder. [required]
   * - ``-f, --notation``
     - choice[decimal|hexa]
     - decimal
     - 
     - Format of array items: decimal or hexadecimal.
   * - ``-t, --type``
     - choice[byte|word|long]
     - —
     - 
     - Unsigned data type for array items: byte, word, or long.
   * - ``-e, --endian``
     - choice[little|big]
     - —
     - 
     - Byte order of array items.
   * - ``-n, --num-per-line``
     - IntRange(1-9999)
     - 80
     - 
     - Number of array elements per line. [1<=x<=9999]
   * - ``-a, --array-name``
     - string
     - —
     - 
     - Name of the output array. Defaults to the input file base name.
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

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
     - —
     - 
     - Input font file path [required]
   * - ``-o, --output-dir``
     - path
     - —
     - 
     - Output folder
   * - ``-j, --json``
     - flag
     - —
     - 
     - Output in JSON format
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show help and exit.

img_cvt for BT82X [BT82X]
-------------------------

Convert images

.. code-block:: console

   eab_tools.exe 82x img_cvt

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
     - —
     - **REQUIRED**
     - Set input file [required]
   * - ``-o, --output-dir``
     - path
     - —
     - **REQUIRED**
     - Set output folder [required]
   * - ``-n, --output-name``
     - string
     - —
     - 
     - Set asset name (no extension)
   * - ``-f, --format``
     - string
     - —
     - **REQUIRED**
     - Set output format (e.g. ASTC_5x5, YCBCR, LA8, etc.) YCBCR, ASTC_4x4, 5x4, 5x5, 6x5, 6x6, 8x5, 8x6, 8x8, 10x5, 10x6, 10x8, 10x10, 12x10, 12x12 ARGB8, ARGB6, RGB8, RGB6, PALETTEDARGB8, LA8, LA4, LA2, LA1 [required]
   * - ``-d, --dither-algo``
     - DitherAlgoType
     - FLOYD_STEINBERG
     - 
     - Dithering algorithm (partial name accepted, e.g. "ostro", "jjn", "bayer4"): Error Diffusion : FLOYD_STEINBERG, FLOYD_STEINBERG_SERPENTINE, JARVIS_JUDICE_NINKE, STUCKI, ATKINSON, BURKES, SIERRA_3, SIERRA_2, SIERRA_LITE, STEVENSON_ARCE, OSTROMOUKHOV, RIEMERSMA Ordered : BAYER_2x2, BAYER_4x4, BAYER_8x8, VOID_AND_CLUSTER, DISPERSED_DOT, CLUSTERED_DOT, HALFTONE Noise : WHITE_NOISE, BLUE_NOISE Iterative : DBS (slow) None : NONE
   * - ``-e, --astc-effort``
     - choice[exhaustive|thorough|medium|fast|fastest]
     - fastest
     - 
     - Set ASTC effort level
   * - ``-a, --astc-params``
     - string
     - —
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
     - Height of multi-cell bitmap for ASTC only.
   * - ``-r, --alpha-area``
     - string
     - —
     - 
     - format: Set alpha area (left,top,right,bottom)
   * - ``-l, --alpha-value``
     - int
     - 100
     - 
     - format: Set alpha value [default: 100]
   * - ``-Z, --zorder``
     - IntRange(-1-255)
     - -1
     - 
     - Z-order (Morton code) value (0-255). Default: -1 (disable). [-1<=x<=255]
   * - ``-g, --gen-app``
     - choice[FT4222|MPSSE]
     - —
     - 
     - Generate sample application for FT4222/MPSSE platform
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

img_cvt for Previous EVE chip [Pre-BT82X]
-----------------------------------------

Convert images

.. code-block:: console

   eab_tools.exe pre82x img_cvt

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
     - —
     - **REQUIRED**
     - Set input file [required]
   * - ``-o, --output-dir``
     - path
     - —
     - **REQUIRED**
     - Set output folder [required]
   * - ``-n, --output-name``
     - string
     - —
     - 
     - Set asset name (no extension)
   * - ``-f, --format``
     - string
     - —
     - **REQUIRED**
     - Set output format (e.g. ASTC_5x5, YCBCR, LA8, etc.) YCBCR, ASTC_4x4, 5x4, 5x5, 6x5, 6x6, 8x5, 8x6, 8x8, 10x5, 10x6, 10x8, 10x10, 12x10, 12x12 ARGB8, ARGB6, RGB8, RGB6, PALETTEDARGB8, LA8, LA4, LA2, LA1 [required]
   * - ``-d, --dither-algo``
     - DitherAlgoType
     - FLOYD_STEINBERG
     - 
     - Dithering algorithm (partial name accepted, e.g. "ostro", "jjn", "bayer4"): Error Diffusion : FLOYD_STEINBERG, FLOYD_STEINBERG_SERPENTINE, JARVIS_JUDICE_NINKE, STUCKI, ATKINSON, BURKES, SIERRA_3, SIERRA_2, SIERRA_LITE, STEVENSON_ARCE, OSTROMOUKHOV, RIEMERSMA Ordered : BAYER_2x2, BAYER_4x4, BAYER_8x8, VOID_AND_CLUSTER, DISPERSED_DOT, CLUSTERED_DOT, HALFTONE Noise : WHITE_NOISE, BLUE_NOISE Iterative : DBS (slow) None : NONE
   * - ``-e, --astc-effort``
     - choice[exhaustive|thorough|medium|fast|fastest]
     - fastest
     - 
     - Set ASTC effort level
   * - ``-a, --astc-params``
     - string
     - —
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
     - Height of multi-cell bitmap for ASTC only.
   * - ``-g, --gen-app``
     - flag
     - —
     - 
     - Generate sample application for FT4222/MPSSE platform
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

img_val for BT82X [BT82X]
-------------------------

Validate image compatibility

.. code-block:: console

   eab_tools.exe 82x img_val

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
     - —
     - **REQUIRED**
     - Set input image [required]
   * - ``-o, --output-dir``
     - path
     - —
     - 
     - Set output folder
   * - ``-c, --optimize``
     - flag
     - —
     - 
     - Optimize image before validation
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

img_val for Previous EVE chip [Pre-BT82X]
-----------------------------------------

.. code-block:: console

   eab_tools.exe pre82x img_val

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
     - —
     - **REQUIRED**
     - Set input image [required]
   * - ``-o, --output-dir``
     - path
     - —
     - 
     - Set output folder
   * - ``-e, --eve-chip``
     - string
     - BT81X
     - 
     - Set EVE chip: FT80X, FT81X, BT88X, or BT81X [default: BT81X]
   * - ``-c, --optimize``
     - flag
     - —
     - 
     - Optimize image before validation
   * - ``-r, --resize``
     - flag
     - —
     - 
     - Resize image if needed (only works with -c)
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

font for BT82X [BT82X]
----------------------

Convert EVE fonts

.. code-block:: console

   eab_tools.exe 82x font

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
     - Font structure.
   * - ``-i, --infile``
     - path
     - —
     - 
     - Input font file.
   * - ``-r, --input-range``
     - string
     - —
     - 
     - Input character range (e.g., U+0000-U+007F).
   * - ``-u, --utf8-file``
     - path
     - —
     - 
     - file PATH UTF-8 file to convert.
   * - ``-o, --output-dir``
     - path
     - —
     - 
     - Output directory.
   * - ``-s, --point-size``
     - int
     - 25
     - 
     - Font point size.
   * - ``-D, --dpi``
     - int
     - 72
     - 
     - setting.
   * - ``-l, --first-character``
     - int
     - 1
     - 
     - First character code.
   * - ``-d, --address``
     - int
     - 0
     - 
     - Start address.
   * - ``-m, --symbol``
     - flag
     - —
     - 
     - Symbol font encoding.
   * - ``-B, --flag-bin``
     - flag
     - —
     - 
     - Binary output flag.
   * - ``-W, --flag-cjk``
     - flag
     - —
     - 
     - Flag for CJK fonts.
   * - ``-R, --relocate``
     - flag
     - —
     - 
     - Relocate font.
   * - ``-S, --add-space``
     - flag
     - False
     - 
     - Assign the space character to code point 0x20.
   * - ``-p, --gen-preview``
     - flag
     - —
     - 
     - Generate preview.
   * - ``-g, --gen-source``
     - string
     - —
     - 
     - Generator source: FT4222 or MPSSE.
   * - ``-E, --bitmap-format``
     - string
     - L4
     - 
     - Bitmap format: ASTC, L1, L2, L4, L8.
   * - ``-b, --astc-block``
     - string
     - auto
     - 
     - block TEXT ASTC block footprint.
   * - ``-e, --astc-effort``
     - choice[thorough|exhaustive|medium|fast|fastest]
     - fast
     - 
     - effort: thorough, exhaustive, medium, fast, fastest.
   * - ``-K, --extended-kerning``
     - flag
     - —
     - 
     - Enable extended kerning.
   * - ``-L, --ordinal-mode``
     - flag
     - —
     - 
     - Ordinal mode.
   * - ``-x, --astc-path``
     - path
     - —
     - 
     - Path to astcenc encoder.
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

font for Previous EVE chip [Pre-BT82X]
--------------------------------------

.. code-block:: console

   eab_tools.exe pre82x font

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
     - Font structure.
   * - ``-i, --infile``
     - path(exists)
     - —
     - 
     - Input font file.
   * - ``-u, --utf8-file``
     - path
     - —
     - 
     - file PATH UTF-8 file to convert.
   * - ``-r, --input-ranges``
     - string
     - —
     - 
     - Character range: U+xxxx-U+xxxx.
   * - ``-o, --output-dir``
     - path
     - —
     - 
     - Output directory.
   * - ``-s, --point-size``
     - int
     - 20
     - 
     - Font point size.
   * - ``-D, --dpi``
     - int
     - 72
     - 
     - DPI setting
   * - ``-l, --first-character``
     - int
     - 1
     - 
     - First character code.
   * - ``-d, --address``
     - int
     - 0
     - 
     - Start address.
   * - ``-c, --command``
     - choice[setfont|setfont2]
     - setfont2
     - 
     - Coprocessor command.
   * - ``-m, --symbol``
     - flag
     - —
     - 
     - Symbol font encoding.
   * - ``-E, --bitmap-format``
     - string
     - L4
     - 
     - Bitmap format: ASTC, L1, L2, L4, L8.
   * - ``-S, --add-space``
     - flag
     - False
     - 
     - Assign the space character to code point 0x20.
   * - ``-N, --bt817-escape-line-feed``
     - flag
     - —
     - 
     - Escape line feed for BT817.
   * - ``-p, --gen-preview``
     - flag
     - —
     - 
     - Generate preview.
   * - ``-g, --gen-source``
     - flag
     - —
     - 
     - Generator source: FT4222 or MPSSE.
   * - ``-b, --astc-block``
     - string
     - auto
     - 
     - block TEXT ASTC block footprint.
   * - ``-e, --astc-effort``
     - choice[thorough|exhaustive|medium|fast|fastest]
     - fast
     - 
     - effort: thorough, exhaustive, medium, fast, fastest.
   * - ``-x, --astc-encoder``
     - path
     - astcenc.exe
     - 
     - Path to ASTC encoder (ext only)
   * - ``-L, --ordinal-mode``
     - flag
     - —
     - 
     - Ordinal mode.
   * - ``-R, --ram-address``
     - flag
     - —
     - 
     - Use RAM address.
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

animation for BT82X [BT82X]
---------------------------

Convert GIF animation

.. code-block:: console

   eab_tools.exe 82x animation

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
     - —
     - **REQUIRED**
     - Input GIF animation file
   * - ``-o, --output-folder``
     - path
     - —
     - **REQUIRED**
     - Output folder path [required]
   * - ``-n, --output-name``
     - string
     - output
     - 
     - Set asset name (no extension)
   * - ``-e, --astc-effort``
     - choice[thorough|exhaustive|medium|fast|fastest]
     - fastest
     - 
     - ASTC encoding effort level
   * - ``-f, --astc-block``
     - choice
     - 8x8
     - 
     - ASTC block footprint
   * - ``-t, --tile-size``
     - string
     - auto
     - 
     - Tile size, "not apply", "auto", or e.g., 3x4
   * - ``-x, --astcenc``
     - path
     - —
     - 
     - Path to astcenc.exe
   * - ``-v, --address-value``
     - int
     - 0
     - 
     - Memory address value (must be multiple of 4)
   * - ``-r, --reloc``
     - flag
     - —
     - 
     - Enable relocation
   * - ``-g, --gen-source``
     - choice[FT4222|MPSSE]
     - —
     - 
     - Generate source file for FT4222 or MPSSE platforms
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

animation for Previous EVE chip [Pre-BT82X]
-------------------------------------------

.. code-block:: console

   eab_tools.exe pre82x animation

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
     - —
     - **REQUIRED**
     - Input GIF animation file
   * - ``-o, --output-folder``
     - path(exists)
     - —
     - **REQUIRED**
     - Output folder path [required]
   * - ``-n, --output-name``
     - string
     - output
     - 
     - Set asset name (no extension)
   * - ``-e, --astc-effort``
     - choice[thorough|exhaustive|medium|fast|fastest]
     - fastest
     - 
     - ASTC encoding effort level
   * - ``-f, --astc-block``
     - choice
     - 8x8
     - 
     - ASTC block footprint
   * - ``-t, --tile-size``
     - string
     - auto
     - 
     - Tile size, "not apply", "auto", or e.g., 3x4
   * - ``-x, --astc-encode``
     - path(exists)
     - astcenc.exe
     - 
     - Path to astc encoder
   * - ``-a, --memory-type``
     - choice[FLASH|RAM_G]
     - FLASH
     - 
     - Memory device: RAM_G or FLASH
   * - ``-v, --address-value``
     - int
     - 0
     - 
     - Memory address value (must be multiple of 4)
   * - ``-g, --gen-app``
     - flag
     - False
     - 
     - Generate sample application
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

flash_gen for BT82X [BT82X]
---------------------------

Build flash image

.. code-block:: console

   eab_tools.exe 82x flash_gen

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
     - —
     - 
     - Input asset files (positional; multiple allowed)
   * - ``-o, --output-dir``
     - path
     - —
     - **REQUIRED**
     - Set output folder [required]
   * - ``-n, --output-name``
     - string
     - flash
     - 
     - Set output name (default: flash)
   * - ``-b, --blob``
     - path
     - —
     - 
     - Set blob file
   * - ``-d, --gen-edf``
     - flag
     - —
     - 
     - Generate EDF block
   * - ``-k, --no-align``
     - flag
     - —
     - 
     - Disable alignment
   * - ``-I, --input-list``
     - path
     - —
     - 
     - Path to a text file listing all input files
   * - ``-g, --gen-source``
     - string
     - FT4222
     - 
     - Generator source: FT4222 or MPSSE.
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

flash_gen for Previous EVE chip [Pre-BT82X]
-------------------------------------------

.. code-block:: console

   eab_tools.exe pre82x flash_gen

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
     - —
     - 
     - Input asset files (positional; multiple allowed)
   * - ``-o, --output-dir``
     - path
     - —
     - **REQUIRED**
     - Set output folder [required]
   * - ``-n, --output-name``
     - string
     - flash
     - 
     - Set output name (default: flash)
   * - ``-b, --blob``
     - path
     - —
     - 
     - Set blob file
   * - ``-d, --gen-edf``
     - flag
     - —
     - 
     - Generate EDF block
   * - ``-k, --no-align``
     - flag
     - —
     - 
     - Disable alignment
   * - ``-I, --input-list``
     - path
     - —
     - 
     - Path to a text file listing all input files
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

flash_prog for BT82X [BT82X]
----------------------------

Program SPI flash

.. code-block:: console

   eab_tools.exe 82x flash_prog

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
     - —
     - 
     - Detect flash chip (safe = no write)
   * - ``--check-type``
     - flag
     - —
     - 
     - Check flash chip type (NOR / NAND)
   * - ``--erase``
     - flag
     - —
     - 
     - Erase entire flash chip
   * - ``--update``
     - path(exists)
     - —
     - 
     - Update file to flash (erase then write)
   * - ``--update-verify``
     - path(exists)
     - —
     - 
     - Update flash then verify
   * - ``--program``
     - path(exists)
     - —
     - 
     - Program file onto factory-state flash
   * - ``--verify``
     - path(exists)
     - —
     - 
     - Compare flash content with file
   * - ``--read``
     - path
     - —
     - 
     - Dump flash content to file
   * - ``--readinfo``
     - flag
     - —
     - 
     - Retrieve flash chip information
   * - ``--readsfdp``
     - flag
     - —
     - 
     - Read SFDP block
   * - ``--tx``
     - string
     - —
     - 
     - Send raw flash command
   * - ``--rx``
     - int
     - 1
     - 
     - Expected response length for --tx command
   * - ``--write-nand``
     - path(exists)
     - —
     - 
     - Write file to NAND flash
   * - ``--scan-nand``
     - flag
     - —
     - 
     - Scan NAND flash for bad blocks
   * - ``--sanitize-nand``
     - flag
     - —
     - 
     - Sanitize NAND flash bad blocks
   * - ``--map-nand``
     - int int
     - —
     - 
     - Map bad block to good block
   * - ``--offset``
     - int
     - —
     - 
     - Start offset address
   * - ``--length``
     - string
     - —
     - 
     - Read length (4096-byte aligned or end)
   * - ``--verbose``
     - flag
     - False
     - 
     - Print additional messages
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

flash_prog for Previous EVE chip [Pre-BT82X]
--------------------------------------------

.. code-block:: console

   eab_tools.exe pre82x flash_prog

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
     - chip [BT815/6|BT817/8] EVE chip generation.
   * - ``--detect``
     - choice[all|safe]
     - —
     - 
     - Detect flash chip (safe = no write)
   * - ``--erase``
     - flag
     - —
     - 
     - Erase entire flash chip
   * - ``--newblob``
     - path(exists)
     - —
     - 
     - Write blob file into flash
   * - ``--update``
     - path(exists)
     - —
     - 
     - Write file to flash (erase then write)
   * - ``--update-verify``
     - path(exists)
     - —
     - 
     - Write file to flash and verify
   * - ``--program``
     - path(exists)
     - —
     - 
     - Program file to factory-state flash
   * - ``--read``
     - path
     - —
     - 
     - Dump flash content to file
   * - ``--verify``
     - path(exists)
     - —
     - 
     - Verify flash content against file
   * - ``--readinfo``
     - flag
     - —
     - 
     - Read flash chip information
   * - ``--readsfdp``
     - flag
     - —
     - 
     - Read SFDP block
   * - ``--tx``
     - string
     - —
     - 
     - Send raw flash command
   * - ``--rx``
     - int
     - 1
     - 
     - Expected response length for --tx command
   * - ``--offset``
     - int
     - —
     - 
     - Start offset address
   * - ``--length``
     - string
     - —
     - 
     - Read length (4096-byte aligned or end)
   * - ``--chip-id``
     - flag
     - —
     - 
     - Read chip ID
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

disassembler for BT82X [BT82X]
------------------------------

Disassemble EVE commands

.. code-block:: console

   eab_tools.exe 82x disassembler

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
     - —
     - **REQUIRED**
     - Input file to disassemble. [required]
   * - ``-o, --output-dir``
     - path
     - —
     - **REQUIRED**
     - Output folder. [required]
   * - ``-d, --detail``
     - flag
     - —
     - 
     - Set detailed output format.
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

disassembler for Previous EVE chip [Pre-BT82X]
----------------------------------------------

.. code-block:: console

   eab_tools.exe pre82x disassembler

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
     - —
     - **REQUIRED**
     - Input file to disassemble. [required]
   * - ``-o, --output-dir``
     - path
     - —
     - **REQUIRED**
     - Output folder. [required]
   * - ``-c, --chip``
     - string
     - BT81X
     - 
     - Set EVE chip: BT81X, FT81X, or FT80X. [default: BT81X]
   * - ``-d, --detail``
     - flag
     - —
     - 
     - Set detailed output format.
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

video for BT82X [BT82X]
-----------------------

Convert video

.. code-block:: console

   eab_tools.exe 82x video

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
     - —
     - **REQUIRED**
     - Input video file [required]
   * - ``-o, --output-dir``
     - path
     - —
     - **REQUIRED**
     - Output folder [required]
   * - ``-r, --resolution``
     - string
     - 1920:1200
     - 
     - Scale format: <width>:<height> [default: 1920:1200]
   * - ``-t, --frame-rate``
     - float
     - 0
     - 
     - Frame rate (fps), use 0 to keep original
   * - ``-a, --avg-bitrate``
     - string
     - —
     - 
     - Average bit rate (optional)
   * - ``-m, --max-bitrate``
     - string
     - —
     - 
     - Max bit rate (optional)
   * - ``-b, --buffer-size``
     - string
     - —
     - 
     - Video buffer size (optional)
   * - ``-f, --audio-format``
     - choice
     - 3
     - 
     - Audio format (0-LINEAR, 1-ULAW, 2-ADPCM, 3-S16, 4-S16S) [default: 3]
   * - ``-s, --sample-rate``
     - int
     - —
     - 
     - Audio sample rate. Use 0 to keep original,
   * - ``-c, --channel``
     - choice[mix|left|right]
     - —
     - 
     - Audio channel
   * - ``-p, --ffmpeg-options``
     - string
     - —
     - 
     - Additional FFMPEG command-line options
   * - ``-g, --gen-app``
     - choice[FT4222|MPSSE]
     - —
     - 
     - Generate sample project for FT4222/MPSSE platform
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

video for Previous EVE chip [Pre-BT82X]
---------------------------------------

.. code-block:: console

   eab_tools.exe pre82x video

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
     - —
     - **REQUIRED**
     - Input video file [required]
   * - ``-o, --output-dir``
     - path(exists)
     - —
     - **REQUIRED**
     - Output folder [required]
   * - ``-r, --resolution``
     - string
     - 800:480
     - 
     - Scale format: <width>:<height> [default: 1920:1200]
   * - ``-t, --frame-rate``
     - float
     - 0
     - 
     - Frame rate (fps), use 0 to keep original
   * - ``-p, --ffmpeg-options``
     - string
     - —
     - 
     - Additional FFMPEG command-line options
   * - ``-a, --avg-bitrate``
     - string
     - —
     - 
     - Average bit rate (optional)
   * - ``-m, --max-bitrate``
     - string
     - —
     - 
     - Max bit rate (optional)
   * - ``-b, --buffer-size``
     - string
     - —
     - 
     - Video buffer size (optional)
   * - ``-s, --sample-rate``
     - choice
     - —
     - 
     - Audio sample rate. Use 0 to keep original,
   * - ``-g, --gen-src``
     - flag
     - —
     - 
     - Generate sample project
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

audio for BT82X [BT82X]
-----------------------

Convert audio

.. code-block:: console

   eab_tools.exe 82x audio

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
     - —
     - **REQUIRED**
     - Input audio file [required]
   * - ``-o, --outfolder``
     - path
     - —
     - **REQUIRED**
     - Output folder [required]
   * - ``-s, --sample-rate``
     - int
     - 0
     - 
     - Sample rate (0 or one of: 8000, 11025, 16000, 22050, 32000, 37800, 44056, 44100, 48000) [default: 0]
   * - ``-c, --container``
     - choice[wav|raw]
     - wav
     - 
     - Container format
   * - ``-m, --channel``
     - choice[mix|left|right]
     - mix
     - 
     - Audio channel selection
   * - ``-r, --remove-list-chunk``
     - flag
     - —
     - 
     - Remove LIST chunk from WAV
   * - ``-p, --ffmpeg-options``
     - string
     - —
     - 
     - Additional FFMPEG command-line options
   * - ``-g, --gen-src``
     - choice[FT4222|MPSSE]
     - —
     - 
     - Generate sample application for FT4222/MPSSS platform
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

audio for Previous EVE chip [Pre-BT82X]
---------------------------------------

.. code-block:: console

   eab_tools.exe pre82x audio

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
     - —
     - **REQUIRED**
     - Input auido file [required]
   * - ``-o, --output``
     - path
     - —
     - **REQUIRED**
     - Output folder [required]
   * - ``-s, --sample-rate``
     - choice
     - —
     - **REQUIRED**
     - Sample rate (0 or one of: 8000, 11025, 16000, 22050, 32000, 37800, 44056, 44100, 48000) [default: 0]
   * - ``-w, --writehdr``
     - flag
     - —
     - 
     - Write header (output .mov). Not suitable for EVE usage
   * - ``-p, --ffmpeg-options``
     - string
     - —
     - 
     - Additional FFMPEG command-line options
   * - ``-g, --gen-app``
     - flag
     - —
     - 
     - Generate sample application
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

raw_viewer for BT82X [BT82X]
----------------------------

View RAW image

.. code-block:: console

   eab_tools.exe 82x raw_viewer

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
     - —
     - **REQUIRED**
     - Input raw pixels to visualize [required]
   * - ``-l, --palette``
     - path(exists)
     - —
     - 
     - Input palette LUT file
   * - ``-f, --bitmap-format``
     - string
     - —
     - **REQUIRED**
     - Bitmap format of raw pixels (e.g., ARGB1555, L8, PALETTED565...) [required]
   * - ``-s, --bitmap-size``
     - string
     - —
     - **REQUIRED**
     - Set bitmap width x height, ex: 150x120 [required]
   * - ``-o, --output-dir``
     - path
     - —
     - 
     - Set output folder to save PNG
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

font_encode for BT82X [BT82X]
-----------------------------

Encode text by font map

.. code-block:: console

   eab_tools.exe 82x font_encode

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
     - —
     - **REQUIRED**
     - Text or path to UTF-8 text file to convert. [required]
   * - ``-j, --json``
     - path(exists)
     - —
     - **REQUIRED**
     - Path to json file from fnt_cvt. [required]
   * - ``-u, --unknown-text``
     - string
     - —
     - 
     - Text to replace unknown characters (max 16 characters).
   * - ``-o, --output-dir``
     - path
     - —
     - 
     - Output folder (optional).
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

jpeg_optimize for Previous EVE chip [Pre-BT82X]
-----------------------------------------------

Optimize JPEG

.. code-block:: console

   eab_tools.exe pre82x jpeg_optimize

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
     - —
     - **REQUIRED**
     - Input JPEG file [required]
   * - ``-o, --output-dir``
     - path
     - —
     - 
     - Set output folder
   * - ``-l, --gray``
     - flag
     - —
     - 
     - Convert to grayscale
   * - ``-p, --print-console``
     - flag
     - —
     - 
     - Print output to stdout instead of saving
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

fwtouch for Previous EVE chip [Pre-BT82X]
-----------------------------------------

Customize touch firmware

.. code-block:: console

   eab_tools.exe pre82x fwtouch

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
     - —
     - **REQUIRED**
     - Set input C source file [required]
   * - ``-o, --output``
     - path
     - —
     - **REQUIRED**
     - Set output folder [required]
   * - ``-c, --eve-chip``
     - string
     - BT81X
     - 
     - Chip select [default: BT81X]
   * - ``--version``
     - —
     - —
     - 
     - Show the version and exit.
   * - ``-h, --help``
     - —
     - —
     - 
     - Show the help and exit.

