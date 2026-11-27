var flversion = parseInt(fl.version.split(" ")[1].split(",")[0]);

fl.outputPanel.clear(); // debug purposes

if (flversion >= 8) {
	fl.showIdleMessage(false);
}

function trace() {
	var items = [];
	var i = 0;
	while (i < arguments.length)
		items.push(String(arguments[i++]));
	fl.trace(items.join(", "));
}

if (typeof Array.prototype.indexOf !== "function") {
    Array.prototype.indexOf = function(item) {
        for (var i = 0; i < this.length; i++) {
            if (this[i] === item) {
                return i;
            }
        }
        return -1;
    };
}

var scriptFolder = findScriptURI();

var included = {};
fl.include = function(file) {
	if (included[file]) { return; }
		included[file] = true;
	eval(FLfile.read(scriptFolder+"/bta_src/"+file+".js"));
}

fl.include("SaveData");
fl.include("MaxRects");

///// CONFIGURATION

var symbols = [];
var meshExport = false; // If to use a spritemap or mesh vertex data

// cur bta release version
var _mxiPath = scriptFolder+"/BetterTextureAtlas.mxi";
var BTA_version = "BTA ??? (Missing MXI)";
if (FLfile.exists(_mxiPath))
	BTA_version = "BTA " + FLfile.read(_mxiPath).split('version="')[2].split('"')[0];

trace(BTA_version);
var algorithm = "maxRects";
var onlyVisibleLayers = true;
var optimizeDimensions = true;
var useAutoSize = true;
var maxSheetWidth = 8192;
var maxSheetHeight = 8192;
var optimizeJson = true;
//var flattenSkewing = false;
var allowRotation = true;
var resolution = 1.0;
var version = SaveData.prototype.version;
var ShpPad = 0;
var BrdPad = 0;
var bitDepth = 32;
///// ADDITIONAL BIZZ
var inlineSym = false;
var includeSnd = true;
var includeAs = false;
var compressBmps = true;

var bakedFilters = false;
var bakedTweens = false;
var bakeOneFR = true;
var bakeTexts = false;
/////
var doc = fl.getDocumentDOM();
var lib = doc.library;
var path = "";

var instance = null;
var resScale = 1.0;

function uriToPlatformPath(uri)
{
    if (flversion >= 10)
        return FLfile.uriToPlatformPath(uri)

    var uri = uri.split("file:///").join( "");
    uri = uri.split("%20").join( "");
    uri = uri.split("/").join( "\\");
    uri = uri.split("|").join( ":");
    return uri;
}

function platformPathToURI(path)
{
    if (flversion >= 10)
        return FLfile.platformPathToURI(path)

	var path = uriToPlatformPath(path);
    path = path.split("\\").join( "/");
    path = path.split(":").join( "|");
    path = path.split(" ").join( "%20");
    return "file:///" + path;
}

function findScriptURI()
{
	var err = new Error();
	var stack = err.stack;

	if (stack == null) {
		return fl.configURI + 'Commands';
	}

	var scriptPath = stack.split("\n").join("").split("Error()@:0findScriptURI()@").join("");
	scriptPath = scriptPath.split("@")[0];

	var pathSplit = scriptPath.split(":");
	pathSplit.pop();
	scriptPath = pathSplit.join(":");

	scriptPath = platformPathToURI(scriptPath);
	
	if (FLfile.exists(scriptPath)) {
		pathSplit = scriptPath.split("/");
		pathSplit.pop();
		return pathSplit.join("/");
	}
	
	return fl.configURI + 'Commands';
}

function _main()
{
	if (doc == null)
	{
		alert("You need to be in an document in order to export the atlas");
		return;
	}

	if (flversion >= 10) {
		var profileXML = fl.getDocumentDOM().exportPublishProfileString(); 
		if (profileXML != null) {
			onlyVisibleLayers = profileXML.split("<InvisibleLayer>")[1].charAt(0) == "0";
		}
	}

	if (doc.selection.length > 0)
	{
		var i = 0;
		while (i < doc.selection.length)
		{
			var object = doc.selection[i];
			if (object.elementType == "instance")
				symbols.push(object.libraryItem.name);
			if (doc.selection.length == 1)
				instance = object;
			i++;
		}
	}
	else if (lib.getSelectedItems().length > 0)
	{
		var items = lib.getSelectedItems();
		while (items.length > 0)
			symbols.push(items.shift().name);
	}
	
	if (symbols.length <= 0)
	{
		alert("No symbol has been selected");
		return;
	}

	if (flversion <= 12)
	{
		alert("WARNING:\n\nEven though it's functional, we heavily recommend using a newer Flash version, such as Adobe Animate 22!");
		if (flversion < 10) {
			alert("WARNING:\n\nThis Flash version doesn't support a spritesheet exporter.\nA replacement exporter will be used with a 2880x2880 limit.\nMake sure to have your PNG export dpi settings set to 72.\n\nSwitch to Flash CS4 or newer for bigger sizes.")
		}
	}

	var res = 1.0;
	var optDimens = "true";
	var optAn = "true";
	//var flatten = "false";
	var allRot = "true";
	
	//var rawXML = fl.runScript(scriptFolder+"/bta_src/save.js", "xmlData", symbols.join("_bta_"), scriptFolder);

	SaveData.setupSaves(scriptFolder);
	var rawXML = SaveData.xmlData(symbols.join("_bta_"), scriptFolder);
	var xPan = SaveData.openXMLFromString(rawXML, scriptFolder);

	if (xPan == null)
	{
		alert("ERROR: Failed loading XML Panel");
		return;
	}
	
	if (xPan.dismiss == "cancel")
	{
		trace("Operation cancelled");
		return;
	}

	var curTl = doc.getTimeline();
	var curFr = curTl.currentFrame;
	var tlIndex = doc.currentTimeline;
	var curZoom = doc.zoomFactor;

	ShpPad = parseInt(xPan.ShpPad);
	BrdPad = parseInt(xPan.BrdPad);

	if (isNaN(ShpPad))
		ShpPad = 0;

	if (isNaN(BrdPad))
		BrdPad = 0;

	res = xPan.ResSld;
	optDimens = xPan.OptDimens;
	optAn = xPan.OptAn;
	//flatten = xPan.FlatSke;
	allRot = xPan.Rotate;

	useAutoSize = (xPan.cusWid == "auto" || xPan.cusHei == "auto");
	maxSheetWidth = (xPan.cusWid == "auto") ? 8192 : min(parseInt(xPan.cusWid), 8192);
	maxSheetHeight = (xPan.cusHei == "auto") ? 8192 : min(parseInt(xPan.cusHei), 8192);

	bitDepth = (xPan.imgFormat == "PNG 8 bits") ? 8 : 32;
	algorithm = (xPan.algorithm == "Basic") ? "basic" : "maxRects";

	var dataAdd = FLfile.read(scriptFolder+"/bta_src/saveADDBTA.txt").split("\n");
	inlineSym = dataAdd[0] == "true";
	bakeTexts = dataAdd[1] == "true";
	includeSnd = dataAdd[2] == "true";
	bakeOneFR = dataAdd[3] == "true";
	bakedFilters = dataAdd[4] == "true";
	bakedTweens = dataAdd[5] == "true";
	includeAs = dataAdd[6] == "true";
	compressBmps = dataAdd[7] == "true";

	if (bakedTweens && flversion < 13)
	{
		bakedTweens = false;
		trace("WARNING: Baked tweens is not supported on this flash version.\nTry using Flash Pro CC or newer.");
	}

	
	var fileuri = platformPathToURI(xPan.saveBox);

	optimizeDimensions = (optDimens == "true");
	optimizeJson = (optAn == "true");
	//flattenSkewing = (flatten == "true");
	allowRotation = (allRot == "true");
	resolution = parseFloat(res);
	resScale =  1 / resolution;

	// Reduce if statements
	key = optimizeJson ? function (a, b) {return b} : function (a, b) {return a};

	// First ask for the export folder
	path = formatPath(fileuri);

	// create da texture atlas folder
	if (!FLfile.exists(path))
		FLfile.createFolder(path);

	measure(function() {
	exportAtlas(symbols);
	});

	// check for scene timelines
	if (tlIndex != doc.currentTimeline)
		doc.currentTimeline = tlIndex;

	// check for symbol timelines
	if (lib.itemExists(curTl.name) && doc.getTimeline().name != curTl.name)
		lib.editItem(curTl.name);

	doc.getTimeline().currentFrame = curFr;
	doc.zoomFactor = curZoom;

	if (resizedContain)
		trace("WARNING: some shapes were resized to fit within the 8192px size limit");

	trace("DONE");

	if (flversion >= 8) {
		fl.showIdleMessage(true);
	}
}

function formatPath(path) {
	// TODO: fix the rest of the html special chars crap
	path = path.split("%20").join(" ");
	path = path.split("%27").join("'");
	path = path.split("%5C").join("/");

	var endIndex = path.length - 1;
	while (endIndex >= 0 && path[endIndex] === ' ') {
		endIndex--;
	}

	return path.substring(0, endIndex + 1);
}

var SPRITEMAP_ID;
var TEMP_SPRITEMAP;
var TEMP_ITEM;
var TEMP_TIMELINE;
var TEMP_LAYER;
var smIndex;

var frameQueue;
var dictionary;
var bakedDictionary;

var ogSym;

var oneFrameSymbols;
var bakedTweenedFilters;
var cachedElements;

// Only allow rotation if no movieclip with a filter was baked
// For accuracy reasons
var bakedAFilter;
var bakedFrameFilters;

_main();

function initVars()
{
	SPRITEMAP_ID = "__BTA_TEMP_SPRITEMAP_";
	TEMP_SPRITEMAP = SPRITEMAP_ID + "0";

	frameQueue = [];
	cachedMatrices = [];
	cachedBitmaps = [];
	cachedBitmapsList = new Array();
	cachedTimelineRects = [];
	instanceSizes = [];
	cachedOneFrames = [];
	cachedElements = {};

	lastTimeline = null;
	lastLayer = null;
	lastFrame = null;
	openedSpritemap = false;
	createdLibrary = false;

	dictionary = [];
	bakedDictionary = [];
	smIndex = 0;
	curTweenFrame = -1;

	oneFrameSymbols = {};
	bakedTweenedFilters = {};

	bakedAFilter = false;
	bakedFrameFilters = [];
}

function exportAtlas(symbolNames)
{
	initVars();

	var tmpSymbol = false;
	var symbol;

	if (symbolNames.length == 1)
	{
		symbol = findItem(symbolNames[0]);
	}
	else
	{
		var containerID = SPRITEMAP_ID + "PACKED_SYMBOL";
		symbol = initBtaItem(containerID);
		lib.editItem(containerID);

		tmpSymbol = true;

		var i = 0;
		var startIndex = 0;

		while(i < symbolNames.length)
		{
			var tempName = symbolNames[i];
			var frameCount = max(findItem(tempName).timeline.frameCount - 1, 1);

			var startFrame = symbol.timeline.layers[0].frames[startIndex];
			startFrame.name = tempName;
			startFrame.labelType = "name";

			symbol.timeline.insertFrames(frameCount, false, startIndex);
			symbol.timeline.currentFrame = startIndex;
			fl.getDocumentDOM().library.addItemToDocument({x: 0.0, y: 0.0}, tempName);

			var element = startFrame.elements[0];
			element.symbolType = "graphic"; // make sure all frames get exported

			startIndex += frameCount;
			i++;

			if (i <= symbolNames.length)
				symbol.timeline.insertBlankKeyframe(startIndex);
		}

		if (symbol.timeline.frameCount > 1)
			symbol.timeline.removeFrames(symbol.timeline.frameCount - 1);
	}

	TEMP_ITEM = initBtaItem(TEMP_SPRITEMAP);
	TEMP_TIMELINE = TEMP_ITEM.timeline;
	TEMP_LAYER = TEMP_TIMELINE.layers[0];
	TEMP_TIMELINE.removeFrames(0,0);
	lib.editItem(TEMP_SPRITEMAP);

	ogSym = symbol;

	// Failsafe for invalid export paths
	if (path.indexOf("unknown|") !== -1)
	{
		var defaultOutputFolder = scriptFolder+"/bta_output";
		FLfile.createFolder(defaultOutputFolder);

		path = (defaultOutputFolder + "/" + ogSym.name);
		FLfile.createFolder(path);

		trace("ERROR: Invalid output path, export redirected to " + path);
	}

	//measure(function () {

	// Clear up previous texture atlas files
	if (FLfile.exists(path + '/Animation.json'))
	{
		FLfile.remove(path + '/Animation.json');

		var smFileIndex = 1;
		while (FLfile.exists(path + '/spritemap' + smFileIndex + '.json'))
		{
			FLfile.remove(path + '/spritemap' + smFileIndex + '.json');
			smFileIndex = smFileIndex + 1;
		}
	}

	// Write Animation.json
	FLfile.write(path + "/Animation.json", generateAnimation(symbol));

	TEMP_LAYER.layerType = "normal";
	TEMP_TIMELINE.currentLayer = 0;

	var tempSymbols = [];

	var i = 0;
	while (i < frameQueue.length)
	{
		var elemIndices = frameQueue[i];
		var matrix = cachedMatrices[i];
		var frame = TEMP_LAYER.frames[i];

		var scaleX = 1 / matrix.a;
		var scaleY = 1 / matrix.d;
		
		TEMP_TIMELINE.currentFrame = i;

		if (doc.selection.length > 0)
			doc.selectNone();

		var selection = new Array();
		var frameFilters = new Array();

		// Remove frame filters (only from Animate 2020 upwards)
		if (flversion >= 20)
		{
			var foundFrameFilters = getFrameFilters(TEMP_LAYER, i);
			var cleanupFrameFilters = false;

			forEachFilter(foundFrameFilters, function (filter) {
				if (filter.name == "blurFilter") {
					cleanupFrameFilters = true;
				}
			});	

			if (cleanupFrameFilters)
			{
				TEMP_LAYER.setFiltersAtFrame(i, new Array(0));
				frameFilters = foundFrameFilters;

				var tempItemID = "__BTA_TEMP_FRAMEFILTER_" + tempSymbols.length;
				var tempItem = initBtaItem(tempItemID);
				tempSymbols.push(tempItemID);

				TEMP_TIMELINE.copyFrames(i);
				tempItem.timeline.pasteFrames(0);
				TEMP_TIMELINE.clearFrames(i);

				lib.addItemToDocument({x: 0.0, y: 0.0}, tempItemID);
				frame = TEMP_LAYER.frames[i];
				elemIndices = [0];

				var filterSymbol = frame.elements[0];
				filterSymbol.symbolType = "movie clip"
			}
			else // skip frame cleanup for filtered frames because it already does that up there lol
			{
				if (TEMP_LAYER.setColorTransformAtFrame != null) {
					var color = TEMP_LAYER.getColorTransformAtFrame(i);
					if ((color.colorAlphaPercent != 100 || color.colorRedPercent != 100 ||color.colorGreenPercent != 100 ||color.colorBluePercent != 100) ||
						color.colorAlphaAmount != 0 || color.colorRedAmount != 0 ||color.colorGreenAmount != 0 ||color.colorBlueAmount != 0)
					{
						TEMP_LAYER.setColorTransformAtFrame(i, {
							mode: "none",
							colorAlphaPercent:100, colorRedPercent:100, colorGreenPercent:100, colorBluePercent:100,
							colorAlphaAmount:0, colorRedAmount:0, colorGreenAmount:0, colorBlueAmount:0
						});	
					}
				}

				if (TEMP_LAYER.setBlendModeAtFrame != null) {
					TEMP_LAYER.setBlendModeAtFrame(i, "normal");
				}
			}

		}

		var e = 0;
		var elements = frame.elements;
		while (e < elements.length)
		{
			var element = elements[e];
			element.locked = false;
			var exportElem = elemIndices.indexOf(e) !== -1;

			if (exportElem)
			{
				if (element.elementType != "shape") {
					element.rotation = 0;
					element.skewX = 0;
					element.skewY = 0;
				}

				if (element.blendMode != null)
					element.blendMode = "normal";

				if (element.colorMode != null)
					element.colorMode = "none";

				//if (element.elementType == "text") {
				// TODO: reduce the size of the text down to its minimun size
				//}

				var tweenFilters = bakedTweenedFilters[i];
				var filters = (tweenFilters != null) ? tweenFilters : element.filters;
				filters = (filters == null) ? frameFilters : filters.concat(frameFilters);

				if (hasFilters(filters))
				{
					doc.selectNone();
					element.selected = true;
		
					if (bakedFilters) {
						forEachFilter(filters, function (filter) {
							switch (filter.name)
							{
								case "glowFilter":
								case "blurFilter":
									filter.blurX /= matrix.a;
									filter.blurY /= matrix.d;
									bakedAFilter = true; // only apply for blur type filters
								break;
							}
						});
						doc.setFilters(filters);
					}
					else {
						doc.setFilters(new Array(0));
					}
				}
			}
			else
			{
				selection[selection.length] = element;
			}

			e++;
		}

		// push frame filters found bounds to queue to fix the spritemap later
		// adobe animate likes to make me suffer and export frames like absolute dogshit
		if (frameFilters.length > 0) {
			bakedFrameFilters[i] = getElementRect(filterSymbol, null, true, null, {x: scaleX, y:scaleY});
		}

		if (selection.length > 0)
		{
			doc.selectNone();
			doc.selection = selection;
			doc.deleteSelection(); // TODO: this sometimes causes crashes on CS6 downwards, look into it
		}

		// make each limb a group so its easier to prepare it for export, normal shapes tend to corrupt easily
		doc.selectNone();

		//var canGroup = true;
		var lastFrame = TEMP_LAYER.frames[i-1];
		var canGroup = true

		if (frame.tweenType == "shape" || (lastFrame != null && lastFrame.tweenType == "shape"))
			canGroup = false;

		if (canGroup) {
			doc.selectAll();
			doc.group();
		}
		
		// apply the scale
		var group = frame.elements[0];
		group.scaleX = scaleX;
		group.scaleY = scaleY;

		// group.width & group.height is innacurate in some cases
		var groupBounds = doc.getSelectionRect();
		var groupWidth = groupBounds.right - groupBounds.left;
		var groupHeight = groupBounds.bottom - groupBounds.top;

		// after the size is recalculated, make sure its pixel perfect
		group.scaleX = (scaleX * Math.ceil(groupWidth) / groupWidth);
		group.scaleY = (scaleY * Math.ceil(groupHeight) / groupHeight);

		// make sure the element is inside the render bounds of the spritesheet exporter
		// also helps a bit with float point accuracy
		var selection = new Array();
		selection[0] = group;
		doc.selection = selection;
		doc.setSelectionBounds({left: 0, top: 0, right: groupWidth, bottom: groupHeight});

		doc.selectNone();

		i++;
	}
	
	if (flversion < 12) // Custom spritesheet export fallback for versions without the spritesheet exporter
	{
		var shapeLength = TEMP_TIMELINE.frameCount;
		var SPRITESHEET_ID = "__BTA_TEMP_SPRITESHEET_";

		var sheetItem = initBtaItem(SPRITESHEET_ID);
		lib.editItem(sheetItem.name);



		var sheet = legacySpritesheet(shapeLength, sheetItem);


		var smPath = path + "/spritemap1";
		writeFile(smPath + ".json", sheet.json);

		if (FLfile.exists(smPath + ".png"))
			FLfile.remove(smPath + ".png");

		var panelContents = "";

		if (flversion >= 8) {
			var tmpPanel = fl.configURI + '_temp_panel.txt';
			fl.outputPanel.save(tmpPanel);
			if (FLfile.exists(tmpPanel)) {
				panelContents = FLfile.read(tmpPanel).replace(/\r\n?/g, "\n");
				FLfile.remove(panelContents);
			}
		}

		// utility stuff im too lazy to add outside
		var generateTempDocument = function () {
			var tempDoc = fl.createDocument("timeline");

			var spritesheetLayers = sheetItem.timeline.layers;
			var tempDocTimeline = tempDoc.getTimeline();
			var i = 0;
			while (i < spritesheetLayers.length) {

				sheetItem.timeline.setSelectedLayers(i++, true);
				sheetItem.timeline.copyFrames(0);

				var index = tempDocTimeline.addNewLayer("");
				tempDocTimeline.setSelectedLayers(index, true);
				tempDocTimeline.pasteFrames(0);
			}

			var docPath = fl.configURI + '_temp_doc.fla';
			fl.saveDocument(tempDoc, docPath);

			return tempDoc;
		}

		var closeTempDocument = function (tempDoc) {
			fl.closeDocument(tempDoc, false);
			var docPath = fl.configURI + '_temp_doc.fla';
			if (FLfile.exists(docPath))
				FLfile.remove(docPath);
		}
		
		if (flversion >= 10 && ((sheet.width > 2880) || (sheet.height > 2880))) // CS4+ Adobe AIR method
		{
			// prepare and save a temp document for the spritemap
			var tempDoc = generateTempDocument();
			var tempDocTimeline = tempDoc.getTimeline();

			var asFrame = tempDocTimeline.layers[0].frames[0];
			var asCode = FLfile.read(scriptFolder+"/bta_src/flash/PNGEncoder.as");
			asCode = asCode.split("$SHEETWIDTH").join(String(sheet.width));
			asCode = asCode.split("$SHEETHEIGHT").join(String(sheet.height));
			asCode = asCode.split("$SPRITEMAPPATH").join(uriToPlatformPath(smPath).split("\\").join("\\\\") + ".png");
			asFrame.actionScript = asCode;

			// TODO: double check that AIR is available for this session of flash cs4

			// prepare publish profile for png
			var tempProfile = fl.configURI + "_temp_air.xml";
			tempDoc.exportPublishProfile(tempProfile);

			var xml = FLfile.read(tempProfile);
			xml = xml.split('name="Default"').join('name="AIREXPORT"');
			xml = xml.split("<html>1</html>").join("<html>0</html>");
			xml = xml.split("<Version>10</Version>").join("<Version>9</Version>");
			xml = xml.split("<ExternalPlayer>FlashPlayer10</ExternalPlayer>").join("<ExternalPlayer>AdobeAIR1_1</ExternalPlayer>");

			FLfile.write(tempProfile, xml);
    		tempDoc.importPublishProfile(tempProfile);

			// move shit from the last fla to this one
			tempDoc.selectAll();
			var rect = tempDoc.getSelectionRect();
			tempDoc.moveSelectionBy({x:-rect.left, y: -rect.top});
			//tempDoc.setSelectionBounds({left: 0, top: 0, right: rect.right - rect.left, bottom: rect.bottom - rect.top});
			tempDoc.width = doc.width;
			tempDoc.height = doc.height;

			//tempDoc.publish();

			//var docExporting = true;
			tempDoc.testMovie();

			//while (docExporting) {
			//	try {
			//		closeTempDocument(tempDoc);
			//		docExporting = false;
			//	} catch (e) {}
			//}

			closeTempDocument(tempDoc);

			if (FLfile.exists(tempProfile))
				FLfile.remove(tempProfile);
		}
		else if (flversion >= 8) // Flash 8+ PNG export method
		{
			var ogWidth = doc.width;
			var ogHeight = doc.height;

			doc.width = Math.floor(sheet.width);
			doc.height = Math.floor(sheet.height);

			// TODO: force dpi to 72, somehow
			doc.exportPNG(smPath, true, true);
			renameFile(smPath + "img.png", smPath + ".png");

			doc.width = ogWidth;
			doc.height = ogHeight;
		}
		else // Flash MX 2004 PNG Publish export method
		{
			// prepare and save a temp document for the spritemap
			var tempDoc = generateTempDocument();
			tempDoc.width = Math.floor(sheet.width);
			tempDoc.height = Math.floor(sheet.height);

			// prepare publish profile for png
			var tempProfile = fl.configURI + "_temp_png.xml";
			tempDoc.exportPublishProfile(tempProfile);

			var xml = FLfile.read(tempProfile);
			xml = xml.split('name="Default"').join('name="PNGEXPORT"');
			xml = xml.split("<html>1</html>").join("<html>0</html>");
			xml = xml.split("<flash>1</flash>").join("<flash>0</flash>");
			xml = xml.split("<png>0</png>").join("<png>1</png>");

			FLfile.write(tempProfile, xml);
    		tempDoc.importPublishProfile(tempProfile);

			// move shit from the last fla to this one
			tempDoc.selectAll();
			var rect = tempDoc.getSelectionRect();
			tempDoc.setSelectionBounds({left: 0, top: 0, right: rect.right - rect.left, bottom: rect.bottom - rect.top});

			tempDoc.publish();

			var pngURI = platformPathToURI(tempDoc.path).split(".fla").join(".png");
			if (FLfile.exists(pngURI)) {
				renameFile(pngURI, smPath + ".png");
			}

			closeTempDocument(tempDoc);

			if (FLfile.exists(tempProfile))
				FLfile.remove(tempProfile);
		}

		if (panelContents.length > 0) {
			trace(panelContents);
		}

		doc.selectNone();
		doc.exitEditMode();

		lib.deleteItem(SPRITESHEET_ID);
		lib.deleteItem(TEMP_SPRITEMAP);
	}
	else // Use the actual spritesheet exporter on CS6 and above
	{
		doc.selectNone();
		doc.exitEditMode();

		// Generate Spritemap
		var sm = makeSpritemap();
		sm.addSymbol(TEMP_ITEM);

		var smData = {sm: sm, index:0, symbol: TEMP_ITEM};
		spritemaps = [smData];

		// Divide Spritemap if overflowed
		if (sm.overflowed) {
			divideSpritemap(smData, TEMP_ITEM);
		}

		var i = 0;
		while (i < spritemaps.length) {
			var id = SPRITEMAP_ID + i;
			var exportId = (i == 0) ? 1 : Math.abs(i - spritemaps.length - 1);

			exportSpritemap(id, path, spritemaps[i], exportId);
			i++;
		}
	}

	if (tmpSymbol)
		lib.deleteItem(symbol.name);

	var ts = 0;
	while (ts < tempSymbols.length) {
		lib.deleteItem(tempSymbols[ts++]);
	}

	trace("Exported to folder: " + uriToPlatformPath(path));
}

function cleanElement(elem)
{
	elem.scaleX = elem.scaleY = 1;
	elem.rotation = 0;
	elem.skewX = elem.skewY = 0;
}

function initBtaItem(ID)
{
	if (lib.itemExists(ID))
	{
		trace("WARNING: removing " + ID + " item");
		lib.deleteItem(ID);
	}

	lib.addNewItem("graphic", ID);
	return findItem(ID);
}

var spritemaps;

function divideSpritemap(smData, symbol)
{
	var parent = smData.sm;
	var framesLength = symbol.timeline.layers[0].frames.length;

	if (framesLength === 1)
	{
		alert("ERROR: A shape couldn't fit inside the spritemap");
		return;
	}

	var nextSmID = SPRITEMAP_ID + spritemaps.length;
	var nextSmSymbol = initBtaItem(nextSmID);

	var cutFrames = Math.floor(framesLength * 0.5);
	symbol.timeline.copyFrames(cutFrames, framesLength);
	nextSmSymbol.timeline.pasteFrames(0, (framesLength - cutFrames));
	symbol.timeline.removeFrames(cutFrames, framesLength);

	var nextSm = makeSpritemap();
	var nextSmData = {sm: nextSm, index: cutFrames + smData.index, symbol: nextSmSymbol};
	spritemaps.push(nextSmData);
	nextSm.addSymbol(nextSmSymbol);

	parent.removeSymbol(symbol);
	parent.addSymbol(symbol);

	if (parent.overflowed) {
		divideSpritemap(smData, symbol);
	}

	if (nextSm.overflowed) {
		divideSpritemap(nextSmData, nextSmSymbol);
	}
}

function exportSpritemap(id, exportPath, smData, index)
{
	var smPath = exportPath + "/spritemap" + index;
	var smSettings = {format: "png", bitDepth: bitDepth, backgroundColor: "#00000000"};
	var sm = smData.sm;

	var exportSheet = function () {
		//if (FLfile.exists(smPath + ".png"))	 FLfile.remove(smPath + ".png")
		//if (FLfile.exists(smPath + ".json")) FLfile.remove(smPath + ".json")
		sm.exportSpriteSheet(smPath, smSettings, true);
	}

	exportSheet();

	if (optimizeDimensions && flversion > 12) for (__ = 0; __ < 2; __++) // TODO: figure out a better way to double-check trimmed resolutions
	{
		var smWidth = 1;
		var smHeight = 1;

		var meta = FLfile.read(smPath + ".json").split("\t").join("").split(" ").join("");
		var atlasLimbs = meta.split(id);
		atlasLimbs.splice(0, 1);

		var i = 0;
		var l = atlasLimbs.length;
		while (i < l)
		{
			var limbData = atlasLimbs[i++].split("{").join("").split("}").join("").split("\n");
			var splitFrame = limbData[1].substring(8).split(",");

			var x = parseInt(splitFrame[0].substring(4));
			var y = parseInt(splitFrame[1].substring(4));
			var w = parseInt(splitFrame[2].substring(4));
			var h = parseInt(splitFrame[3].substring(4));

			smWidth = Math.max(smWidth, x + w);
			smHeight = Math.max(smHeight, y + h);
		}

		var w = smWidth + BrdPad;
		var h = smHeight + BrdPad;

		sm.autoSize = false;
		sm.sheetWidth = w;
		sm.sheetHeight = h;

		// this shouldnt happen (most of the time)
		// but just in case, fuck it
		var hasOverflowed = false
		while (sm.overflowed)
		{
			w += 2;
			h += 2;

			if (w > maxSheetWidth || h > maxSheetHeight) {
				hasOverflowed = true;
				trace("ERROR: Couldn't trim spritemap" + index +" correctly");
				break;
			}

			sm.sheetWidth = w;
			sm.sheetHeight = h;
		}

		if (!hasOverflowed) {
			exportSheet();
		}
	}

	// Parse and change json to spritemap format
	var meta = FLfile.read(smPath + ".json").split("\t").join("").split(" ").join("");
	var atlasLimbs = meta.split(id);
	atlasLimbs.splice(0, 1);

	var smJson = ['{"ATLAS":{"SPRITES":[\n'];

	var l = 0;
	while (l < atlasLimbs.length)
	{
		var limbData = atlasLimbs[l].split("\n");

		var name = parseInt(formatLimbName(limbData[0].slice(0, -2))) + smData.index;
		var frame = limbData[1].substring(9, limbData[1].length - 2);
		var rotated = limbData[2].slice(0, -1);

		var isRotated = rotated == '"rotated":true';

		// expand the frame a pixel because animate makes em too small for some reason
		var frameValues = frame.split(",");
		
		var x = parseInt(frameValues[0].substring(4, frameValues[0].length));
		var y = parseInt(frameValues[1].substring(4, frameValues[1].length));
		var w = parseInt(frameValues[2].substring(4, frameValues[2].length));
		var h = parseInt(frameValues[3].substring(4, frameValues[3].length));

		// small offset because the spritesheet exporter trim is broken
		// TODO: check if this happens on all flash/animate versions
		// only tested on Animate 22 so far
		if (isRotated) {
			var elem = smData.symbol.timeline.layers[0].frames[name - smData.index].elements[0];
			var diffW = Math.round(w - (elem.height));
			if (Math.abs(diffW) <= 2)
				x -= diffW;
		}

		var frameFilterBounds = bakedFrameFilters[name];
		if (frameFilterBounds != null) {

			var filterWidth = Math.round(frameFilterBounds.right - frameFilterBounds.left);
			var filterHeight = Math.round(frameFilterBounds.bottom - frameFilterBounds.top);

			if (w >= (filterWidth * 2)) {
				x += Math.round((w-filterWidth)/2);
				w = filterWidth;
			}
			if (h >= (filterHeight * 2)) {
				y += Math.round((h-filterHeight)/2);
				h = filterHeight;
			}
		}

		// expand frame to reduce sharp edges
		// TODO: replace with a frameoffset value
		x -= 1; y -= 1;
		w += 2; h += 2;
		
		frameValues[0] = '"x":' + x;
		frameValues[1] = '"y":' + y;
		frameValues[2] = '"w":' + w;
		frameValues[3] = '"h":' + h;

		smJson.push('{"SPRITE":{"name":"' +  name + '",' + frameValues.join(",") + ',' + rotated + '}}');
		if (l < atlasLimbs.length - 1) smJson.push(',\n');
		l++;
	}

	smJson.push(']},\n"meta":');

	var metaData = atlasLimbs.pop().split('"meta":')[1];
	metaData = metaData.split(sm.app.split(" ").join("")).join(sm.app + " (Better TA Extension)");
	smJson.push(metaData.split('"scale":"1"').join('"resolution":"' + resolution + '"').slice(0, -1));

	FLfile.write(smPath + ".json", smJson.join(""));

	// delete spritemap temp
	// i usually turn this off when debugging shit
	lib.deleteItem(id);
}

function makeSpritemap() {
	var sm = new SpriteSheetExporter;
	sm.layoutFormat = "JSON-Array";
	sm.algorithm = (flversion <= 12) ? "basic" : algorithm;
	sm.autoSize = useAutoSize;
	if (!useAutoSize) {
		sm.sheetWidth = maxSheetWidth;
		sm.sheetHeight = maxSheetHeight;
	}
	sm.borderPadding = max(BrdPad, 1);
	sm.shapePadding = max(ShpPad, 1);
	sm.allowRotate = allowRotation && !bakedAFilter;
	sm.allowTrimming = true;
	sm.stackDuplicate = true;
	return sm;
}

function generateAnimation(symbol)
{
	initJson();
	push("{\n");

	// Add Animation
	jsonHeader(key("ANIMATION", "AN"));
	jsonStr(key("name", "N"), doc.name.split(".fla").join(""));

	if (instance != null) {
		curTweenFrame = 0;
		jsonHeader(key("StageInstance", "STI"));
		parseSymbolInstance(instance);
		curTweenFrame = -1;
		push('},\n');
	}

	jsonStr(key("SYMBOL_name", "SN"), formatSymbolName(symbol.name));
	jsonHeader(key("TIMELINE", "TL"));
	parseSymbol(symbol);
	push('}');

	var animJson;

	var makeBitmaps = function () {
		var i = 0;
		while (i < cachedBitmapsList.length) {
			makeBitmapItem(cachedBitmapsList[i++]);
		}
	}

	// Add Symbol Dictionary
	if (dictionary.length > 0 || bakedDictionary.length > 0)
	{
		if (inlineSym)
		{
			push(',\n');
			jsonHeader(key("SYMBOL_DICTIONARY", "SD"));
			jsonArray(key ("Symbols", "S"));

			var dictIndex = 0;
			while (dictIndex < dictionary.length)
			{
				var symbol = findItem(dictionary[dictIndex++]);
				curSymbol = symbol.name;
				if (curSymbol == ogSym.name)
					continue;
				
				push('{\n');
				jsonStr(key("SYMBOL_name", "SN"), formatSymbolName(curSymbol));
				jsonHeader(key("TIMELINE", "TL"));
				parseSymbol(symbol);
				push('},');
			}

			makeBitmaps();
			
			dictIndex = 0;
			while (dictIndex < bakedDictionary.length)
			{
				var bakedSymbol = bakedDictionary[dictIndex++];
				push(bakedSymbol.json);
				push(',');
			}

			removeTrail(1);
			push(']}');
		}
		else
		{
			push("}");
			animJson = closeJson();
			ensureLibrary();

			var pushSymbolLibrary = function (symbolName, jsonContent)
			{
				var pathDict = symbolName.split("/");
				var folderStuff = "";
				var foldI = 0;
				
				while (foldI < pathDict.length - 1)
				{
					if (folderStuff != "") folderStuff += "/";
					folderStuff += pathDict[foldI];
					FLfile.createFolder(path + "/LIBRARY/" + folderStuff);
					foldI++;
				}
	
				writeLibraryFile(symbolName, jsonContent, "json");
			}

			var dictIndex = 0;
			while (dictIndex < dictionary.length)
			{
				var symbol = findItem(dictionary[dictIndex++]);
				curSymbol = symbol.name;
				if (curSymbol == ogSym.name)
					continue;
				
				initJson();
				push("{");
				push(parseSymbol(symbol));
				pushSymbolLibrary(curSymbol, closeJson());
			}

			makeBitmaps();

			dictIndex = 0;
			while (dictIndex < bakedDictionary.length)
			{
				var symbol = bakedDictionary[dictIndex++];
				pushSymbolLibrary(symbol.name, symbol.json);
			}
		}
	}

	// Add Metadata
	if (inlineSym)
	{
		push(",\n");
		jsonHeader(key("metadata", "MD"));
		metadata();
		push('}}');
		animJson = closeJson();
	}
	else
	{		
		initJson();
		push("{\n");
		metadata();
		push("}\n");

		FLfile.write(path + "/metadata.json", closeJson());
	}

	return animJson;
}

function metadata()
{
	var accName = doc.name.split(".");
	accName.pop();

	jsonStr(key("version", "V"), BTA_version);
	jsonStr(key("flVersion", "FLV"), getFlashVersionName() + " (" + (fl.version.split(",").join(".")) + ")");
	jsonStr(key("name", "N"), accName.join("."));
	jsonStr(key("backgroundColor", "BGC"), doc.backgroundColor);
	jsonVar(key("width", "W"), doc.width);
	jsonVar(key("height", "H"), doc.height);
	jsonVar(key("asVersion", "ASV"), (doc.asVersion != null) ? doc.asVersion : 2);
	jsonVarEnd(key("framerate", "FRT"), doc.frameRate);
}

function getFlashVersionName() {
	switch (flversion) {
		case 7:  return "Macromedia Flash MX 2004";
		case 8:  return "Macromedia Flash 8";
		case 9:  return "Adobe Flash CS3";
		case 10: return "Adobe Flash CS4";
		case 11: return "Adobe Flash CS5";
		case 12: return "Adobe Flash CS6";
		case 13: return "Adobe Flash Professional CC";
		case 14: return "Adobe Flash CC 14";
		case 15: return "Adobe Flash CC 15";
		case 16:
		case 17: return "Adobe Animate CC 17";
		case 18: return "Adobe Animate CC 18";
		case 19: return "Adobe Animate CC 19";
		case 20: return "Adobe Animate 20";
		case 21: return "Adobe Animate 21";
		case 22: return "Adobe Animate 22";
		case 23: return "Adobe Animate 23";
		case 24: return "Adobe Animate 24";
    }
    return "fl" + String(flversion);
}

var filteredFrameIndices;

function pushFilteredFrame(timeline, layerIndex, frameIndex, frameFilters)
{
	var filteredFrame = timeline.layers[layerIndex].frames[frameIndex];
	bakedAFilter = true;

	if (filteredFrameIndices == null)
		filteredFrameIndices = {};

	if (filteredFrame.startFrame == frameIndex)
	{
		filteredFrameIndices[filteredFrame] = smIndex;
		var endFrameIndex = filteredFrame.startFrame + filteredFrame.duration - 1;
		var duration = (endFrameIndex - frameIndex) + 1;
		
		var elementIndices = [];
		var elementsLength = filteredFrame.elements.length;
		var i = 0;
		while (i < elementsLength) {
			elementIndices.push(i++);
		}
		pushElementsFromFrame(timeline, layerIndex, frameIndex, elementIndices, endFrameIndex);
		smIndex += duration;
	}

	// fake smIndex
	var smIndexCopy = filteredFrameIndices[filteredFrame] + (frameIndex - filteredFrame.startFrame);

	// would prefer using getFrameBounds but the dimensions of elements are fucked when frame filtered
	TEMP_TIMELINE.currentFrame = smIndexCopy;
	doc.selectNone();
	doc.selectAll();
	var bounds = doc.getSelectionRect();
	expandBounds(bounds, frameFilters);
	doc.selectNone();

	// compress the filter if necessary
	var filtersScale = getFiltersScale(frameFilters);
	var atlasMatrix = makeMatrix(filtersScale.x, 0, 0, filtersScale.y, bounds.left, bounds.top);
	
	push("{");
	parseAtlasInstance(atlasMatrix, smIndexCopy, false, true);
	push("}");
}

function pushOneFrameSymbol(symbolInstance, timeline, layerIndex, frameIndex, elemIndex, shapeGroupIndex)
{
	var item = symbolInstance.libraryItem;
	var name = item.name;

	if (oneFrameSymbols[name] != null)
		return;

	oneFrameSymbols[name] = smIndex;
	pushElementsFromFrame(timeline, layerIndex, frameIndex, [elemIndex]);

	// break apart the source shape group
	if (shapeGroupIndex != null) {
		var shapeGroup = TEMP_LAYER.frames[smIndex].elements[shapeGroupIndex];
		doc.selectNone();
		doc.selection = [shapeGroup];
		doc.breakApart();
	}
	else {
		shapeGroupIndex = 0;
	}

	var element = TEMP_LAYER.frames[smIndex].elements[shapeGroupIndex+elemIndex];
	cleanElement(element);
	smIndex++;
}

var cachedOneFrames;

function isOneFrame(itemTimeline)
{
	if (!bakeOneFR)
		return false;

	var id = itemTimeline.name;

	if (cachedOneFrames[id] != null)
		return cachedOneFrames[id];

	var result = false;
	var layers = itemTimeline.layers;

	var usedLayers = [];
	var usedLayerCount = 0;
	var l = 0;
	while (l < layers.length) {
		var layer = layers[l];
		if (layer.layerType == "normal") {
			usedLayers.push(l);
			usedLayerCount++;
		}
		l++;
	}
	
	if (itemTimeline.frameCount === 1) // Basic one frame check
	{
		if (usedLayerCount > 1) {
			result = true;
		} else {
			var frame = layers[0].frames[0];

			result = false;
			if (frame.elements.length > 1) {
				result = true;
			} else if (frame.elements.length == 1) {
				result = frame.elements[0].elementType == "shape";
			}
		}
	}
	else if (usedLayerCount == 1) // "Advanced" one frame check, maybe should make it a setting because i can see this being a bit costy
	{
		var usedLayer = layers[usedLayers[0]];
		result = isBakeableTimeline(usedLayer.frames[0].startFrame, itemTimeline);
	}

	cachedOneFrames[id] = result;
	return result;
}

function isBakeableTimeline(targetKeyframe, timeline)
{
	var l = 0;
	var layers = timeline.layers;
	while (l < layers.length)
	{
		var layer = layers[l++];
		var f = 0;
		while (f < layer.frames.length)
		{
			var frame = layer.frames[f++];

			// Has more than one keyframe
			if (frame.startFrame !== targetKeyframe)
				return false;

			// Has blend mode filter, dont bake
			var frameBlend = getFrameBlend(layer, frame.startFrame);
			if (frameBlend != "normal")
				return false;

			var e = 0;
			while (e < frame.elements.length) {
				var element = frame.elements[e++];
				if (element.elementType == "instance" && element.instanceType == "symbol")
				{
					// Has blend mode filter, dont bake
					if (element.blendMode != "normal")
						return false;
					
					// Check if element can be cached in one frame
					if (element.symbolType == "graphic") {
						if (!isOneFrame(element.libraryItem.timeline))
							return false;
					}
				}
				else if (element.elementType == "shape" && element.isGroup && element.members != null && element.members.length > 0)
					return false;
			}
		}
	}

	return true;
}

function parseSymbol(symbol)
{
	var timeline = symbol.timeline;
	var layers = timeline.layers;

	jsonArray(key("LAYERS", "L"));

	if (isOneFrame(timeline) && oneFrameSymbols[symbol.name] != null)
	{
		makeBasicLayer(function () {
			var index = oneFrameSymbols[symbol.name];
			var bounds = getFrameBounds(timeline, 0);
			var scale = getMatrixScale(bounds.right - bounds.left, bounds.bottom - bounds.top);
			var matrix = makeMatrix(scale, 0, 0, scale, bounds.left, bounds.top);

			resizeInstanceMatrix(curSymbol, matrix);
			parseAtlasInstance(matrix, index, false, true);
		}, timeline.frameCount);
		return;
	}

	var l = 0;
	while (l < layers.length)
	{
		var layer = layers[l];
		var layerType = layer.layerType;

		if (isValidLayer(layer))
		{
			var lockedLayer = layer.locked;
			layer.locked = false;

			push('{\n');
			jsonStr(key("Layer_name", "LN"), layer.name);

			switch (layerType)
			{
				case "mask":
					jsonStr(key("Layer_type", "LT"), key("Clipper", "Clp"));
				if (layer.parentLayer != undefined)
						jsonStr(key("Parent_layer", "PL"), layer.parentLayer.name);
				break;
				case "masked":
					jsonStr(key("Clipped_by", "Clpb"), layer.parentLayer.name);

				break;
				case "folder":
					
					if (layer.parentLayer != undefined)
					{
						jsonStr(key("Layer_type", "LT"), key("Folder", "Fld"));
						jsonStrEnd(key("Parent_layer", "PL"), layer.parentLayer.name);
					}
					else
						jsonStrEnd(key("Layer_type", "LT"), key("Folder", "Fld"));
				break;
				// not planning on adding these
				case "guide":
				case "guided":
				case "normal":
					if (layer.parentLayer != undefined)
						jsonStr(key("Parent_layer", "PL"), layer.parentLayer.name);
				break;
			}

			if (layerType != "folder") {
				parseFrames(layer.frames, l, timeline);
				curFrameMatrix = null;
			}

			push('},');

			layer.locked = lockedLayer;
		}
		l++;
	}

	removeTrail(1);
	push(']}');
}

function makeBasicFrame(elementCallback, index, duration)
{
	push('{');
	jsonVar(key("index", "I"), index);
	jsonVar(key("duration", "DU"), duration);
	jsonArray(key("elements", "E"));
	push('{');
	if (elementCallback != null)
		elementCallback();
	push('}]}');
}

function makeBasicLayer(elementCallback, duration) {
	push('{');
	jsonStr(key("Layer_name", "LN"), "Layer 1");
	jsonArray(key("Frames", "FR"));
	makeBasicFrame(elementCallback, 0, duration);
	push(']}]}');
}

function parseFrames(frames, layerIndex, timeline)
{
	jsonArray(key("Frames", "FR"));

	var layer = timeline.layers[layerIndex];
	

	var f = 0;
	while (f < frames.length)
	{
		var frame = frames[f];
		var isKeyframe = (f === frame.startFrame);

		var rigParent = (flversion >= 20) ? layer.getRigParentAtFrame(f) : undefined;
		var hasRig = (rigParent != undefined);
		
		var tweenType = frame.tweenType;
		var isTweenedFrame = (tweenType != "none");
		var canBeTween = isTweenedFrame && (frame.tweenObj != null);
		var bakeTween = canBeTween ? ((tweenType == "shape") || bakedTweens) : false; // force bake shape tweens
		
		// setup for baked tweens crap
		if (curTweenFrame > -1)
		{
			curTweenMatrix = null;
			curTweenColorTransform = null;
			curTweenFilters = null;
			curTweenFrame = -1;
		}

		var frameFilters = getFrameFilters(timeline.layers[layerIndex], f);
		var bakeFrameFilters = bakedFilters && frameFilters.length > 0;

		if (isKeyframe || bakeTween || bakeFrameFilters || hasRig)
		{
			if (canBeTween && bakeTween) {
				if (isKeyframe) {
					var isShapeTween = (tweenType == "shape");
					if (isShapeTween) // parse shape tween type
					{
						var tweenLength = parseShapeTween(frame, timeline, layerIndex);
						f += tweenLength;
						continue;
					}
				}
				else // parse other tween types
					setupBakedTween(frame, f);
			}

			push('{\n');

			if (frame.name.length > 0)
				jsonStr(key("name", "N"), frame.name);

			if (canBeTween && !bakeTween)
			{
				jsonHeader(key("tween", "TWN"));

				var eases = frame.getCustomEase();
				var isCubic = eases != null;
				if (isCubic)
				{
					jsonArray(key("curve", "CV"));
					var e = 0;
					while (e < eases.length)
					{
						var field = eases[e++];
						push('{"x":' + field.x +
						',"y":' + field.y + "},\n");
					}
	
					if (eases.length > 0)
						removeTrail(2);
					
					push("],\n");
				}
				else
				{
					jsonVar(key("ease", "ES"), frame.tweenEasing);
				}
	
				switch (frame.tweenType)
				{
					case "motion": // "classic"
						jsonStr(key("type", "TP"), key("motion", "MT"));
						jsonStr(key("rotate", "RT"), frame.motionTweenRotate);
						jsonVar(key("rotateTimes", "RTT"), frame.motionTweenRotateTimes);
						jsonVar(key("scale", "SL"), frame.motionTweenScale);
						jsonVar(key("snap", "SP"), frame.motionTweenSnap);
						jsonVarEnd(key("sync", "SC"), frame.motionTweenSync);
					break;
					case "motion object":
						jsonStr(key("type", "TP"), key("motion_OBJECT", "MTO"));
						parseMotionObject(xmlToObject(frame.getMotionObjectXML()));
					break;
					case "IK pose":
						removeTrail(2); // TODO: look where the IK pose tween variables are stored
					break;
					case "shape": break; // unused, shape tweens are force baked
				}	
	
				push("},\n");
			}

			if (includeSnd && frame.soundLibraryItem != null)
			{
				ensureLibrary();
				
				var ext = (frame.soundLibraryItem.originalCompressionType == "RAW") ? ".wav" : ".mp3";
				var fileName = frame.soundLibraryItem.name;
				if (fileName.indexOf(ext) === -1)
					fileName += ext;
				
				frame.soundLibraryItem.exportToFile(path + "/LIBRARY/" + fileName);
				jsonHeader(key("Sound", "SND"));

				jsonStr(key("name", "N"), fileName);
				jsonStr(key("Sync", "SNC"), frame.soundSync);
				jsonStr(key("Loop", "LP"), frame.soundLoopMode);
				
				if (frame.soundLoopMode == "repeat")
					jsonVarEnd(key("Repeat", "RP"), frame.soundLoop);
				else
					removeTrail(1);
				push('},\n');
			}

			if (includeAs && frame.actionScript != null && frame.actionScript.length > 0)
				parseActionScript(frame, layerIndex, timeline);

			jsonVar(key("index", "I"), f);

			var frameDuration = (bakeTween || bakeFrameFilters || hasRig) ? 1 : frame.duration;
			jsonVar(key("duration", "DU"), frameDuration);

			var frameBlend = getFrameBlend(timeline.layers[layerIndex], f);
			if (frameBlend != null && frameBlend != "normal")
				jsonVar(key("blend", "B"), parseBlendMode(frameBlend));

			var frameColorTransform = getFrameColorTransform(timeline.layers[layerIndex], f);
			if (frameColorTransform != null)
				parseColorTransform("advanced", frameColorTransform, null);
			
			if (!bakedFilters && frameFilters.length > 0) {
				parseFilters(frameFilters);
				removeTrail(1);
				push(",");
			}

			curFrameMatrix = (hasRig) ? layer.getRigMatrixAtFrame(f) : null;
			parseElements(frame.elements, f, layerIndex, timeline, frameFilters, null);
			push('},');
		}
		f++;
	}

	removeTrail(1);
	push(']');
}

function parseShapeTween(keyframe, timeline, layerIndex)
{
	lastTimeline = timeline.name;
	lastLayer = layerIndex;
	lastFrame = -1;

	var du = keyframe.duration;

	timeline.setSelectedLayers(layerIndex, true);
	timeline.copyFrames(keyframe.startFrame, keyframe.startFrame + du + 1);
	TEMP_TIMELINE.pasteFrames(smIndex);
	
	var i = 0;
	var startShape = keyframe.elements[0];
	var endShape = TEMP_LAYER.frames[smIndex + du].elements[0];
	
	// prepare lerp function
	var lerp = function(a, b, r) { return a + r * (b - a); }	
	var easePoints = keyframe.getCustomEase("all");
	if (easePoints != null)
		lerp = function (a, b, r) { return customEase(a, b, r, easePoints); }

	while (i < du)
	{
		// manually calculating the tween position because tweenObj.getShape is slow as FUCK
		var t = i / du;
		var left = lerp(startShape.left, endShape.left, t);
		var top = lerp(startShape.top, endShape.top, t);

		makeBasicFrame(function () {
			var mtx = makeMatrix(1, 0, 0, 1, left, top);
			resizeInstanceMatrix(curSymbol, mtx);
			parseAtlasInstance(mtx, smIndex, false, true);
			smIndex++;
		}, keyframe.startFrame + i, 1);
		push((i < du - 1) ? ',\n' : ',');

		i++;
	}

	return du;
}

function parseActionScript(frame, layerIndex, timeline)
{
	ensureLibrary();

	var content = rtrim(frame.actionScript);
	var asId = "AS_" + timeline.name + "_" + layerIndex + "_" + frame.startFrame;

	jsonStr(key("actionScript", "AS"), asId+".as");
	writeLibraryFile(asId, content, "as");
}

var createdLibrary;

function ensureLibrary()
{
	if (createdLibrary)
		return;
	// TODO: if library already exists, remove/clear it first?
	FLfile.createFolder(path + "/LIBRARY");
	createdLibrary = true;
}

function writeLibraryFile(fileName, content, ext)
{
	writeFile(path + "/LIBRARY/" + fileName + "." + ext, content);
}

// This is what pain looks like
// I hope adobe burns to the ground for only allowing this data as a xml
function parseMotionObject(motionData)
{
	// Time Map
	var timemap = motionData.TimeMap;
	jsonHeader(key("timeMap", "TM"));
	jsonVar(key("strength", "S"), timemap.strength);
	jsonStrEnd(key("type", "TP"), timemap.type);
	push("},\n");

	// Property Container
	var propCont = motionData.PropertyContainer.PropertyContainer;
	jsonArray(key("propertyContainer", "PC"));

	var c = 0;
	while (c < propCont.length)
	{
		// only output changed containers
		var cont = propCont[c++];
		if (cont.Property == undefined)
			continue;

		push("{\n");
		jsonStr("ID", cont.id);
		jsonArray(key("properties", "P"));

		var p = 0;
		while (p < cont.Property.length)
		{
			// only output changed properties
			var prop = cont.Property[p++];
			if (!isArray(prop.Keyframe))
				continue;

			push("{\n");
			jsonStr("ID", prop.id);
			jsonArray(key("keyframes", "KFR"));

			var kf = 0;
			while (kf < prop.Keyframe.length)
			{
				var keyframe = prop.Keyframe[kf++];
				push("{\n");
				jsonVar(key("anchor", "ANC"), "[" + keyframe.anchor + "]");
				jsonVar(key("next", "NXT"), "[" + keyframe.next + "]");
				jsonVar(key("previous", "PRV"), "[" + keyframe.previous + "]");
				jsonNumEnd(key("index", "I"), keyframe.timevalue * 0.001);
				push("},");
			}

			removeTrail(1);
			push("]},");
		}

		removeTrail(1);
		push("]},");
	}
	
	removeTrail(1);
	push("]\n");
}

var curFrameMatrix;

var startTweenElements;
var curTweenMatrix;
var curTweenColorTransform;
var curTweenFilters;
var curTweenFrame;

function setupBakedTween(frame, frameIndex)
{
	var tweenType = frame.tweenType;
	var frameOffset = (frameIndex - frame.startFrame);
	
	curTweenFrame = frameOffset;

	if (tweenType !== "shape")
	{
		curTweenMatrix = frame.tweenObj.getGeometricTransform(frameOffset);
		curTweenColorTransform = frame.tweenObj.getColorTransform(frameOffset);
		curTweenFilters = frame.tweenObj.getFilters(frameOffset);
	}
}

function parseElements(elements, frameIndex, layerIndex, timeline, frameFilters, parentShapeGroup)
{
	jsonArray(key("elements", "E"));

	if (elements.length <= 0) // skip calculating anything lol
	{
		removeTrail(1, "");
		push(']\n');
		return;
	}

	if (bakedFilters) {
		if (hasFilters(frameFilters)) {
			pushFilteredFrame(timeline, layerIndex, frameIndex, frameFilters);
			push(']');
			return;
		}
	}

	var e = 0;
	var shapeQueue = [];
	var layer = timeline.layers[layerIndex];

	//var frameFilters = getFrameFilters(layer, frameIndex);
	//var hasFrameFilters = (bakedFilters && frameFilters.length > 0);
	
	var animType = (flversion >= 12) ? layer.animationType : "none";
	if (animType == null)
		animType = "none"; // IK pose

	while (e < elements.length)
	{
		var element = elements[e];
		var elementType = element.elementType;
		var isShape = (elementType == "shape");
		var isShapeGroup = isShape && (element.isGroup && element.members != null && element.members.length > 1);

		if (isShapeGroup) {
			isShape = false;
		}
		
		if (isShape) // Adobe sometimes forgets how their own software works
		{
			shapeQueue.push(e);	
		}
		else
		{
			if (shapeQueue.length > 0)
			{
				push("{");
				parseShape(timeline, layerIndex, frameIndex, shapeQueue)
				push("},\n");
				shapeQueue = [];
			}

			push("{");
		}

		switch (element.elementType)
		{
			case "shape":
				if (isShapeGroup) {
					parseShapeGroup(timeline, layerIndex, frameIndex, e, element);
				}
			break;
			case "instance":
				switch (element.instanceType) {
					case "symbol":

					var bakeInstanceFilters = (bakedFilters && hasFilters(element.filters));
					var bakeInstanceType = (element.symbolType == "screen");
					var bakeInstanceSkew = false;//(flattenSkewing && (element.skewX != 0 || element.skewY != 0));
					var bakeInstance = (bakeInstanceFilters || bakeInstanceSkew || bakeInstanceType);
					
					if (bakeInstance)
					{
						pushElementSpritemap(timeline, layerIndex, frameIndex, [e]);
					}
					else
					{
						if (isOneFrame(element.libraryItem.timeline) && (animType == "none"))
						{
							pushOneFrameSymbol(element, timeline, layerIndex, frameIndex, e, parentShapeGroup);
						}

						parseSymbolInstance(element);
					}

					break;
					case "bitmap":
						parseBitmapInstance(element, timeline, layerIndex, frameIndex, e);
					break;
					// TODO: add missing element instance types
					case "embedded video": break;
					case "linked video": break;
					case "video": break;
					case "compiled clip": break;
				}
			break;
			case "text":
				switch (element.textType)
				{
					case "static": // TODO: add missing text types
					case "dynamic":
					case "input":
						//if (!element.useDeviceFonts || bakeTexts)

						var bakeInstanceFilters = (bakedFilters && hasFilters(element.filters));
						var bakeTextInstance = bakeTexts || bakeInstanceFilters;

						if (bakeTextInstance)
						{
							pushElementSpritemap(timeline, layerIndex, frameIndex, [e]);
						}
						else
						{
							parseTextInstance(element);
						}
					break;
				}
			break;
			// TODO: add missing (deprecated) element types
			case "tlfText": 	break;
			case "shapeObj": 	break;
		}

		if (!isShape)
			push((e < elements.length -1) ? "},\n" : "}");

		e++;
	}

	if (shapeQueue.length > 0) {
		push("{");
		parseShape(timeline, layerIndex, frameIndex, shapeQueue);
		push("}");
	}

	push(']');
}

function parseShapeGroup(timeline, layerIndex, frameIndex, elementIndex, group)
{
	initJson();
	parseElements(group.members, frameIndex, layerIndex, timeline, null, elementIndex);

	curJson[0] = "";
	curJson[1] = "";
	curJson[curJson.length - 1] = "";
	curJson[curJson.length - 2] = "";

	push(closeJson());
}

function parseTextInstance(text)
{
	jsonHeader(key("textFIELD_Instance", "TFI"));
	jsonVar(key("Matrix", "MX"), parseMatrix(text.matrix, true));
	jsonStr(key("text", "TXT"), text.getTextString());
	jsonStr(key("type", "TP"), text.textType);

	var filters = text.filters;
	if (hasFilters(filters) && !bakedFilters) {
		parseFilters(filters);
		removeTrail(1);
		push(",");
	}
	
	if (text.textType != "static")
		jsonStr(key("Instance_name", "IN"), text.name);

	var orientation = null;
	switch (text.orientation)
	{
		case "horizontal":				orientation = key("horizontal", "HR");					break;
		case "vertical left to right":	orientation = key("vertical right to left", "VLTR");	break;
		case "vertical right to left":	orientation = key("vertical right to left", "VRTL");	break;
	}

	if (orientation != null)
		jsonStr(key("orientation", "ORT"), orientation);
	
	if (text.textType != "static")
	{
		var lineType = null;
		switch (text.lineType)
		{
			case "single line": 		lineType = key("single line", "SL"); 				break;
			case "multiline": 			lineType = key("multiline", "ML");			 		break;
			case "multiline no wrap": 	lineType = key("multiline no wrap", "MLN"); 		break;
			case "password": 			lineType = key("password", "PSW"); 					break;
		}
		if (lineType != null)
			jsonStr(key("lineType", "LT"), lineType);	
	}
	
	jsonArray(key("attributes", "ATR"));
	
	var t = 0;
	var index = 0;
	while (t < text.textRuns.length)
	{
		push("{\n");
		var run = text.textRuns[t++];

		jsonVar(key("offset", "OF"), index);
		jsonVar(key("length", "LEN"), run.characters.length);
		jsonVar(key("alias", "ALS"), run.textAttrs.aliasText);
		jsonStr(key("align", "ALN"), run.textAttrs.alignment);
		jsonVar(key("autoKern", "AUK"), run.textAttrs.autoKern);
		jsonVar(key("bold", "BL"), run.textAttrs.bold);
		jsonVar(key("italic", "IT"), run.textAttrs.italic);
		jsonStr(key("charPosition", "CPS"), run.textAttrs.characterPosition);
		jsonVar(key("charSpacing", "CSP"), run.textAttrs.characterSpacing);
		jsonVar(key("lineSpacing", "LSP"), run.textAttrs.lineSpacing);
		jsonStr(key("font", "F"), run.textAttrs.face);
		jsonVar(key("Size", "SZ"), run.textAttrs.size);
		jsonStr(key("color", "C"), run.textAttrs.fillColor);
		jsonStr(key("indent", "IND"), run.textAttrs.indent);
		jsonVar(key("leftMargin", "LFM"), run.textAttrs.leftMargin);
		jsonVar(key("rightMargin", "RFM"), run.textAttrs.rightMargin);
		jsonStrEnd("URL", run.textAttrs.url);
		
		index += run.characters.length;

		push("},\n");
	}

	removeTrail(2);
	push("],\n");

	jsonVar(key("border", "BRD"), text.border);
	jsonVar(key("alias_SHARPNESS", "ALSRP"), text.antiAliasSharpness);
	jsonVar(key("alias_thickness", "ALTHK"), text.antiAliasThickness);
	jsonVarEnd("MAX", text.maxCharacters);

	push("}\n");
}

var cachedMatrices;
var cachedBitmaps;
var cachedBitmapsList;

function makeBitmapItem(name)
{
	var bitmapIndex = cachedBitmaps[name];
	var bitmapMatrix = cachedMatrices[bitmapIndex];

	if (compressBmps)
	{
		var scale = getMatrixScale(0, 0);
		bitmapMatrix.a *= scale;
		bitmapMatrix.d *= scale;
		resizeInstanceMatrix(name, bitmapMatrix);
	}

	initJson();
	push('{\n');

	if (inlineSym) {
		jsonStr(key("SYMBOL_name", "SN"), formatSymbolName(name));
		jsonHeader(key("TIMELINE", "TL"));
	}

	jsonArray(key("LAYERS", "L"));	

	makeBasicLayer(function () {
		parseAtlasInstance(bitmapMatrix, bitmapIndex, true, true);
	}, 1);

	if (inlineSym)
		push('}');

	bakedDictionary.push({name: name, json: closeJson()});
}

function parseBitmapInstance(bitmap, timeline, layerIndex, frameIndex, elemIndex)
{
	var item = bitmap.libraryItem;
	var name = item.name;

	//item.compressionType = "lossless";

	parseSymbolInstance(bitmap, name);

	pushInstanceSize(name,
		compressBmps ? min(Math.abs(bitmap.scaleX), 1) : 1,
		compressBmps ? min(Math.abs(bitmap.scaleY), 1) : 1
	);

	if (cachedBitmapsList.indexOf(name) == -1)
	{
		pushElementsFromFrame(timeline, layerIndex, frameIndex, [elemIndex]);
		cleanElement(TEMP_LAYER.frames[smIndex].elements[elemIndex]);

		cachedBitmapsList.push(name);
		cachedMatrices[smIndex] = makeMatrix(1, 0, 0, 1, 0, 0);
		cachedBitmaps[name] = smIndex;

		smIndex++;
	}
}

function parseShape(timeline, layerIndex, frameIndex, elementIndices)
{
	var shapeBounds = pushShapeSpritemap(timeline, layerIndex, frameIndex, elementIndices);
	if (shapeBounds == null)
		return;
	
	var atlasIndex = smIndex - 1;
	
	var shapeLeft = Number.POSITIVE_INFINITY;
	var shapeTop = Number.POSITIVE_INFINITY;
	var shapeRight = Number.NEGATIVE_INFINITY;
	var shapeBottom = Number.NEGATIVE_INFINITY;

	var s = 0;
	
	while (s < shapeBounds.length)
	{	
		var bounds = shapeBounds[s++];
		shapeLeft = min(shapeLeft, bounds.left);
		shapeTop = min(shapeTop, bounds.top);
		shapeRight = max(shapeRight, bounds.right);
		shapeBottom = max(shapeBottom, bounds.bottom);
	}

	var scale = getMatrixScale(shapeRight - shapeLeft, shapeBottom - shapeTop);
	var mtx = makeMatrix(scale, 0, 0, scale, shapeLeft, shapeTop);
	resizeInstanceMatrix(curSymbol, mtx);
	
	parseAtlasInstance(mtx, atlasIndex, false, true);
}

function isShapeRectangle(shape)
{
	var isRectangle = (shape.contours.length == 2) && (shape.vertices.length === 4);
	if (!isRectangle)
		return false;

	if (isRectangle) {
		isRectangle = shape.contours[1].fill.style == "solid";
		if (isRectangle && (!shape.isRectangleObject)) {
			var verts = shape.vertices;

			// TODO: i think the order of verts is random and needs sorting
			var v0 = {x: Math.floor(verts[2].x), y: Math.floor(verts[2].y)};
			var v1 = {x: Math.floor(verts[0].x), y: Math.floor(verts[0].y)};
			var v2 = {x: Math.floor(verts[1].x), y: Math.floor(verts[1].y)};
			var v3 = {x: Math.floor(verts[3].x), y: Math.floor(verts[3].y)};
	
			isRectangle = (
				(Math.abs(v0.x - v3.x) <= 4) &&
				(Math.abs(v1.x - v2.x) <= 4) &&
				(Math.abs(v0.y - v1.y) <= 4) &&
				(Math.abs(v2.y - v3.y) <= 4)
			);
		}
	}

	return isRectangle;
}

var cachedTimelineRects;

function getObjectSpaceBounds(element) {
	if (element.objectSpaceBounds != null)
		return element.objectSpaceBounds;

	return {
		left: element.left,
		top: element.top,
		right: element.left + element.width,
		bottom: element.top + element.height
	}
}

function getElementRect(element, overrideFilters, includeFilters, frameIndexOffset, scale)
{
	var minX = Number.POSITIVE_INFINITY;
	var minY = Number.POSITIVE_INFINITY;
	var maxX = Number.NEGATIVE_INFINITY;
	var maxY = Number.NEGATIVE_INFINITY;

	if (scale == null)
		scale = {x: 1, y: 1}

	if (frameIndexOffset == null)
		frameIndexOffset = 0;

	if (includeFilters == null)
		includeFilters = true;

	switch (element.elementType)
	{
		case "text":
		case "shape":
			minX = element.left;
			minY = element.top;
			maxX = element.left + element.width;
			maxY = element.top + element.height;

			if (element.isGroup)
			{
				if (element.members != null)
				{
					if (element.members.length == 1) {
						var member = element.members[0];
						if (member.elementType == "instance" && member.instanceType == "symbol")
						{
							if (member.filters != null && member.filters.length > 0)
							{
								var filters = [];
								if (overrideFilters != null)
									filters = filters.concat(overrideFilters);
								filters = filters.concat(member.filters);
								overrideFilters = filters;
							}
						}
					}
				}
			}
		break;
		
		case "instance":	
			switch(element.instanceType)
			{
				case "symbol":
					var timeline = element.libraryItem.timeline;
					var frameIndex = (element.firstFrame != undefined) ? element.firstFrame : 0;
					frameIndex += frameIndexOffset;

					var cachedRect = cachedTimelineRects[timeline.name];
					if (cachedRect != null && cachedRect[frameIndex] != null)
					{
						var frameRect = cachedRect[frameIndex];
						minX = frameRect.left;
						minY = frameRect.top;
						maxX = frameRect.right;
						maxY = frameRect.bottom;
						break;
					}
					
					var frameRect = getFrameBounds(timeline, frameIndex);
					
					minX = frameRect.left;
					minY = frameRect.top;
					maxX = frameRect.right;
					maxY = frameRect.bottom;

					minX += element.left;
					maxX += element.left;
					minY += element.top;
					maxY += element.top;

					if (cachedTimelineRects[timeline.name] == null)
						cachedTimelineRects[timeline.name] = [];

					// cache the rect for later
					cachedTimelineRects[timeline.name][frameIndex] = {
						left: minX,
						top: minY,
						right: maxX,
						bottom: maxY
					}

				break;
				case "bitmap":
					minX = element.left;
					minY = element.top;
					maxX = minX + element.width;
					maxY = minY + element.height;
				break;
			}
		break;
	}

	var bounds = {
		left: minX*scale.x,
		top: minY*scale.y,
		right: maxX*scale.x,
		bottom: maxY*scale.y
	}

	if (includeFilters)
	{
		expandBounds(bounds, overrideFilters != null ? overrideFilters : element.filters);
	}

	return bounds;
}

function expandBounds(bounds, filters)
{
	var instanceFilters = new Array();
	if (filters != null && filters.length > 0)
		instanceFilters = instanceFilters.concat(filters);

	forEachFilter(instanceFilters, function (filter) {
		switch (filter.name)
		{
			case "glowFilter":
				if (filter.inner)
					break;
			case "blurFilter":
				var quality = 1.25;
				if (filter.quality == "medium") 	quality = 2.35;
				else if (filter.quality == "high")	quality = 2.9;
				
				var blurX = filter.blurX;
				var blurY = filter.blurY;

				var expansionX = blurX * quality / 2;
				var expansionY = blurY * quality / 2;
				
				bounds.left -= expansionX;
				bounds.top -= expansionY;
				bounds.right += expansionX;
				bounds.bottom += expansionY;
			break;
		}
	});

	return bounds;
}

function isValidLayer(layer) {
	return (layer.visible || !onlyVisibleLayers) && layer.frameCount > 0 && layer.layerType != "guide" && layer.layerType != "guided";
}

var resizedContain = false;

function getMatrixScale(width, height)
{
	var maxSize = max(width * resolution, height * resolution);
	var mxScale = resScale;
	
	var maxSheetSize = max(maxSheetWidth, maxSheetHeight);

	if (maxSize > maxSheetSize)
	{
		resizedContain = true;
		mxScale = 1.0 / (((maxSheetSize / maxSize) / 1.01) * resolution); // pixel rounding crap
	}
	
	return mxScale;
}

function parseAtlasInstance(matrix, index, skipPush, doMatrixConcat)
{
	if (!skipPush)
	{
		cachedMatrices[index] = matrix;
	}
	
	jsonHeader(key("ATLAS_SPRITE_instance", "ASI"));
	jsonVar(key("Matrix", "MX"), parseMatrix(matrix, doMatrixConcat));
	jsonStrEnd(key("name", "N"), index);
	push('}');
}

var lastTimeline;
var lastLayer;
var lastFrame;

function pushElementsFromFrame(timeline, layerIndex, frameIndex, elementIndices, lastFrameIndex)
{
	if (lastFrameIndex == null)
		lastFrameIndex = frameIndex;

	if (timeline.name != lastTimeline) {
		lastTimeline = timeline.name;
		lastLayer = null;
	}

	if (layerIndex != lastLayer) {
		timeline.setSelectedLayers(layerIndex, true);
		lastLayer = layerIndex;
		lastFrame = null;
	}

	if (lastFrame != frameIndex) {
		timeline.copyFrames(frameIndex, lastFrameIndex);
		lastFrame = frameIndex;
	}

	TEMP_TIMELINE.pasteFrames(smIndex);
	TEMP_TIMELINE.currentFrame = smIndex;

	if (TEMP_LAYER.frames[smIndex].elements.length <= 0)
		return;
	
	var elemFrame = TEMP_LAYER.frames[smIndex];
	if (elemFrame.tweenType != "none")
		elemFrame.tweenType = "none";

	var duration = (lastFrameIndex - frameIndex) + 1;
	if (lastFrameIndex != frameIndex) {
		TEMP_TIMELINE.convertToKeyframes(smIndex, smIndex + duration);
	}

	var i = 0;
	while (i < duration)
	{
		frameQueue.push(elementIndices);
		i++;
	}
}

function getFiltersScale(filters)
{
	if (!bakedFilters)
		return {x: 1, y: 1};

	var scaleXMult = 1;
	var scaleYMult = 1;

	// Scaling down blurry symbols so antialiasing can do the dirty work later
	forEachFilter(filters, function (filter) {
		switch (filter.name) {
			case "blurFilter":
				
				var qualityScale = 0.25;
				if (filter.quality == "medium") qualityScale = 0.375;
				if (filter.quality == "low") 	qualityScale = 0.50;
				scaleXMult *= (filter.blurX / (30 * qualityScale));
				scaleYMult *= (filter.blurY / (30 * qualityScale));
			break;
		}
	});

	if (scaleXMult < 1)
		scaleXMult = 1 / scaleXMult;

	if (scaleYMult < 1)
		scaleYMult = 1 / scaleYMult;

	return {x: max(scaleXMult, 1), y: max(scaleYMult, 1)};
}

function pushElementSpritemap(timeline, layerIndex, frameIndex, elementIndices)
{
	pushElementsFromFrame(timeline, layerIndex, frameIndex, elementIndices);
	var itemName = "_bta_asi_" + smIndex;

	initJson();
	push('{\n');
	
	if (inlineSym) {
		jsonStr(key("SYMBOL_name", "SN"), formatSymbolName(itemName));
		jsonHeader(key("TIMELINE", "TL"));
	}

	jsonArray(key("LAYERS", "L"));

	var elem = TEMP_LAYER.frames[smIndex].elements[elementIndices[0]];
	var elementFilters = curTweenFilters != null ? curTweenFilters : elem.filters;
	
	if (curTweenFilters != null)
		bakedTweenedFilters[smIndex] = curTweenFilters;

	var baseBounds = getObjectSpaceBounds(elem);
	if (elem.libraryItem != null && elem.symbolType != "screen")
		baseBounds = getFrameBounds(elem.libraryItem.timeline, 0);

	var rect = expandBounds(baseBounds, elementFilters);

	var w = rect.right - rect.left;
	var h = rect.bottom - rect.top;
	
	var matScale = getMatrixScale(w, h);

	var matScaleX = matScale;
	var matScaleY = matScale;

	if (bakedFilters)
	{
		var filtersScale = getFiltersScale(elementFilters);
		matScaleX *= filtersScale.x;
		matScaleY *= filtersScale.y;
	}

	var atlasMatrix = makeMatrix(matScaleX, 0, 0, matScaleY, rect.left, rect.top);

	//if (flattenSkewing)
	//{
	//	var m = elem.matrix;
		//var w = (rect.right - rect.left);
		//var h = (rect.bottom - rect.top);

		// TODO: still kinda innacurate, fix it later
		//atlasMatrix.tx += ((w * m.c)) / 2;
		//atlasMatrix.ty += ((h * m.b)) / 2;
	//}

	cachedElements[smIndex] = true;

	makeBasicLayer(function () {
		resizeInstanceMatrix(curSymbol, atlasMatrix);
		parseAtlasInstance(atlasMatrix, smIndex, false, false);
		smIndex++;
	}, 1);

	if (inlineSym)
		push('}');

	var matrix = cloneMatrix(elem.matrix);
	var scaleX = Math.sqrt(matrix.a * matrix.a + matrix.b * matrix.b);
	var scaleY = Math.sqrt(matrix.c * matrix.c + matrix.d * matrix.d);

	if (scaleX !== 0) {
		matrix.a /= scaleX;
		matrix.b /= scaleX;
	}

	if (scaleY !== 0) {
		matrix.c /= scaleY;
		matrix.d /= scaleY;
	}

	bakedDictionary.push({name: itemName, json: closeJson()});
	parseSymbolInstance(elem, itemName, matrix);
}

function forEachFilter(filters, callback)
{
	if (filters == undefined || filters.length <= 0)
		return;

	var f = 0;
	while (f < filters.length) {
		callback(filters[f++]);
	}
}

function getFrameBounds(timeline, frameIndex, layerIndex)
{
	var minX = Number.POSITIVE_INFINITY;
	var minY = Number.POSITIVE_INFINITY;
	var maxX = Number.NEGATIVE_INFINITY;
	var maxY = Number.NEGATIVE_INFINITY;

	var foundElements = 0;
	var l = 0;

	while (l < timeline.layerCount)
	{
		var layer = timeline.layers[l++];
		if (frameIndex > layer.frameCount - 1)
			continue;

		if (layerIndex != null) {
			if (layerIndex != (l - 1))
				continue;
		}

		switch (layer.layerType) {
			case "folder": case "guide": case "guided":
			continue; break;
		}

		var frame = layer.frames[frameIndex];
		var frameOffset = frameIndex - frame.startFrame;

		var e = 0;
		var elems = frame.elements;
		
		while (e < elems.length)
		{
			var elem = elems[e++];
			foundElements++;

			var rect = getElementRect(elem, null, null, frameOffset);
			minX = min(minX, rect.left);
			minY = min(minY, rect.top);
			maxX = max(maxX, rect.right);
			maxY = max(maxY, rect.bottom);
		}
	}

	if (foundElements <= 0) {
		minX = 0;
		minY = 0;
		maxX = 0;
		maxY = 0;
	}

	return {
		left: minX,
		top: minY,
		right: maxX,
		bottom: maxY
	}
}

function pushShapeSpritemap(timeline, layerIndex, frameIndex, elementIndices)
{
	pushElementsFromFrame(timeline, layerIndex, frameIndex, elementIndices);

	TEMP_TIMELINE.currentFrame = smIndex;
	var frameElements = TEMP_LAYER.frames[smIndex].elements;
	doc.selectNone();
	//doc.selectAll();

	if (frameElements.length > 0)
	{
		var selection = new Array();
		var e = 0;
		while (e < frameElements.length) {
			var elem = frameElements[e++];
			if (elem.isGroup && elem.members != null)
				selection[selection.length] = elem;
		}

		if (selection.length > 0) {
			doc.selection = selection;
			try {
				doc.breakApart(); // turn drawing objects/shape groups back into shapes for the stroke cleanup
			} catch (e) {}
		}
	}
	else
	{
		return null; // nothing here
	}

	var frameElements = TEMP_LAYER.frames[smIndex].elements;
	if (flversion > 12) {
		// TODO: checking for the stroke object in a edge object is broken in CS6
		// find out why
		checkShapeStrokes(frameElements, elementIndices);
		frameElements = TEMP_LAYER.frames[smIndex].elements; // reload this for good measure
	}

	
	smIndex++;

	var e = 0;
	var l = frameElements.length;
	var lastWidth = Number.NEGATIVE_INFINITY;
	var lastHeight = Number.NEGATIVE_INFINITY;

	var frameBounds = getObjectSpaceBounds(frameElements[0]);
	var shapes = [];

	// no cleanup needed here
	if (frameElements.length === 1)
	{
		var shape = frameElements[0];
		shapes.push({
			left: shape.left,
			top: shape.top,
			right: shape.left + shape.width,
			bottom: shape.top + shape.height
		});
		return shapes;
	}

	while (e < l)
	{
		if (elementIndices.indexOf(e) !== -1)
		{
			e++;
			continue;
		}

		var elem = frameElements[e++];
		elem.x = frameBounds.right+0.5;
		elem.y = frameBounds.bottom+0.5;
		elem.width = 1;
		elem.height = 1;
	}

	e = 0;

	while (e < l)
	{
		if (elementIndices.indexOf(e) !== -1) // Add the actual parts of the array
		{
			var elem = frameElements[e];
			var elemWidth = Math.round(elem.width);
			var elemHeight = Math.round(elem.height);
			
			// Checking because its both the same shape instance but also not?? Really weird shit
			if (elemWidth != lastWidth && elemHeight != lastHeight)
			{
				// Gotta do this because jsfl scripts cant keep track well of instances data and will randomly corrupt values
				shapes.push({
					left: elem.left,
					top: elem.top,
					right: elem.left + elem.width,
					bottom: elem.top + elem.height
				});

				lastWidth = elemWidth;
				lastHeight = elemHeight;
			}
		}

		e++;
	}

	return shapes;
}

function checkShapeStrokes(frameElements, elementIndices)
{
	var hasLines = false;
	var e = 0;
	var l = frameElements.length;
	var shapeSelection = new Array();
	
	while (e < l)
	{
		if (elementIndices.indexOf(e) !== -1)
		{	
			var shape = frameElements[e];
			shapeSelection[shapeSelection.length] = shape;

			if (!hasLines) {
				var edges = shape.edges;
				if (edges != null) {
					var i = 0;
					var len = edges.length;
					while (i < len)
					{
						var stroke = edges[i++].stroke;
						if ((stroke != null) && (stroke.style != "noStroke")) {
							hasLines = true;
							break;
						}
					}
				}
			}
		}

		e++;
	}

	if (hasLines) {
		doc.selection = shapeSelection;
		doc.convertLinesToFills();
		doc.selectNone();
	}
}

var instanceSizes;
var curSymbol;

function resizeInstanceMatrix(name, matrix)
{
	var maxScale = instanceSizes[name];
	if (maxScale == null)
		return;

	matrix.a /= maxScale[0];
	matrix.d /= maxScale[1];
}

function pushInstanceSize(name, scaleX, scaleY)
{
	var scaleX = Math.abs(scaleX);
	var scaleY = Math.abs(scaleY);

	var curInstanceSize = instanceSizes[curSymbol];
	if (curInstanceSize != null)
	{
		scaleX *= curInstanceSize[0];
		scaleY *= curInstanceSize[1];
	}

	if (instanceSizes[name] == null)
	{
		var list = [scaleX, scaleY];
		instanceSizes[name] = list;
	}
	else
	{
		var list = instanceSizes[name];
		list[0] = max(list[0], scaleX);
		list[1] = max(list[1], scaleY);
	}
}

function getFrameFilters(layer, frameIndex)
{
	if (flversion >= 20 && layer.getFiltersAtFrame != null)
	{
		var filters = layer.getFiltersAtFrame(frameIndex);
		if (filters != null)
			return filters;
	}

	return new Array(0);
}

function getFrameColorTransform(layer, frameIndex)
{
	if (flversion >= 20 && layer.getColorTransformAtFrame != null)
	{
		var colorTransform = layer.getColorTransformAtFrame(frameIndex);
		if (colorTransform != null)
			return colorTransform;
	}

	return null;
}

function getFrameBlend(layer, frameIndex)
{
	if (flversion >= 20 && layer.getBlendModeAtFrame != null)
	{
		var blend = layer.getBlendModeAtFrame(frameIndex);
		if (blend != null)
			return blend;
	}

	return "normal";
}

function parseSymbolInstance(instance, itemName, overrideMatrix)
{
	var bakedInstance = (itemName != undefined);
	jsonHeader(key("SYMBOL_Instance", "SI"));

	if (itemName == undefined)
	{
		item = instance.libraryItem;
		if (item != undefined) {
			itemName = item.name;
			if (dictionary.indexOf(itemName) == -1)
				dictionary.push(itemName);
		}
	}

	if (itemName != undefined) {
		jsonStr(key("SYMBOL_name", "SN"), formatSymbolName(itemName));

		if (!bakedInstance)
		{
			var scaleX = instance.scaleX;
			var scaleY = instance.scaleY;

			if (curFrameMatrix != null)
			{
				scaleX *= curFrameMatrix.a;
				scaleY *= curFrameMatrix.d;
			}

			pushInstanceSize(itemName, scaleX, scaleY);
		}
	}

	if (instance.firstFrame != undefined)
	{
		var firstFrame = instance.firstFrame;

		if (bakedTweens && curTweenFrame > -1)
		{
			var length = instance.libraryItem.timeline.frameCount;
			switch (instance.loop) {
				case "play once": 		firstFrame = Math.min(firstFrame + curTweenFrame, length); break;
				case "loop": 			firstFrame = firstFrame + curTweenFrame % length;		  break;
			}
		}
		
		jsonVar(key("firstFrame", "FF"), firstFrame);
	}

	// TODO: double check this works for baked tweens with last frames
	if (instance.lastFrame != null && instance.lastFrame != -1)
	{
		var lastFrame = instance.lastFrame;
		jsonVar(key("lastFrame", "LF"), lastFrame);
	}

	if (instance.symbolType != undefined) {
		var type;
		switch (instance.symbolType) {
			case "screen":
			case "graphic": 	type = key("graphic", "G"); 	break;
			case "movie clip": 	type = key("movieclip", "MC"); 	break;
			case "button": 		type = key("button", "B"); 		break;
		}
		jsonStr(key("symbolType", "ST"), type);
	}
	else if (bakedInstance) jsonStr(key("symbolType", "ST"), key("movieclip", "MC"));

	if (instance.transformationPoint != null) {
		jsonVar(key("transformationPoint", "TRP"),
			'{"x":' + rValue(instance.transformationPoint.x) +
			',"y":' + rValue(instance.transformationPoint.y) + "}"
		);
	}
	else {
		jsonVar(key("transformationPoint", "TRP"), '{"x":0,"y":0}');
	}

	var colorMode = instance.colorMode;
	var colorValues = instance;
	if (bakedTweens && curTweenColorTransform != null)
	{
		colorMode = "advanced"; // baking the color mode to advanced because im too tired for this shit
	}

	var validColor = colorMode != undefined && colorMode != "none";
	if (validColor)
	{
		if (bakedTweens && curTweenColorTransform != null)
			colorValues = curTweenColorTransform;
	}

	if (validColor)// && !(bakedInstance && bakedFilters))
	{
		parseColorTransform(colorMode, colorValues, instance)
	}

	if (instance.name != undefined && instance.name.length > 0)
		jsonStr(key("Instance_Name", "IN"), instance.name);

	if (instance.loop != undefined) {
		var loop;
		switch (instance.loop) {
			case "play once": 		loop = key("playonce", "PO"); 		break;
			case "single frame":	loop = key("singleframe", "SF");	break;
			case "loop": 			loop = key("loop", "LP");			break;
		}
		jsonStr(key("loop", "LP"), loop);
	}

	if (instance.is3D)	jsonVar(key("Matrix3D", "M3D"), parseMatrix3D(instance.matrix3D));
	else
	{
		var matrix = overrideMatrix != null ? overrideMatrix : instance.matrix;
		jsonVar(key("Matrix", "MX"), parseMatrix(matrix, true));
	}

	if (instance.symbolType != "graphic")
	{
		if (instance.blendMode != null && instance.blendMode != "normal")
			jsonVar(key("blend", "B"), parseBlendMode(instance.blendMode));

		var filters = curTweenFilters != null ? curTweenFilters : instance.filters;

		// Add Filters
		if (hasFilters(filters) && !bakedFilters)
		{
			parseFilters(filters)
		}
		else
		{
			removeTrail(2);
		}
	}
	else removeTrail(2);

	push('}');
}

function parseColorTransform(colorMode, colorValues, instance)
{
	if (colorMode == "advanced")
	{
		var validColor = (colorValues.colorRedPercent != 100) || (colorValues.colorGreenPercent != 100) || (colorValues.colorBluePercent != 100) || (colorValues.colorAlphaPercent != 100) ||
		(colorValues.colorRedAmount != 0) || (colorValues.colorGreenAmount != 0) || (colorValues.colorBlueAmount != 0) || (colorValues.colorAlphaAmount != 0);
		if (!validColor)
			return;
	}

	jsonHeader(key("color", "C"));
	var modeKey = key("mode", "M");

	switch (colorMode)
	{
		case "brightness":
			jsonStr(modeKey, key("Brightness", "CBRT"));
			jsonVarEnd(key("brightness", "BRT"), colorValues.brightness * 0.01);
		break;
		case "tint":
			jsonStr(modeKey, key("Tint", "T"));
			jsonStr(key("tintColor", "TC"), instance.tintColor);
			jsonNumEnd(key("tintMultiplier", "TM"), instance.tintPercent * 0.01);
		break;
		case "alpha":
			jsonStr(modeKey, key("Alpha", "CA"));
			jsonNumEnd(key("alphaMultiplier", "AM"), colorValues.colorAlphaPercent * 0.01);
		break;
		case "advanced":
			jsonStr(modeKey, key("Advanced", "AD"));
			jsonNumChained(key("RedMultiplier", "RM"), colorValues.colorRedPercent * 0.01);
			jsonNumChained(key("greenMultiplier", "GM"), colorValues.colorGreenPercent * 0.01);
			jsonNumChained(key("blueMultiplier", "BM"), colorValues.colorBluePercent * 0.01);
			jsonNum(key("alphaMultiplier", "AM"), colorValues.colorAlphaPercent * 0.01);
			jsonNumChained(key("redOffset", "RO"), colorValues.colorRedAmount);
			jsonNumChained(key("greenOffset", "GO"), colorValues.colorGreenAmount);
			jsonNumChained(key("blueOffset", "BO"), colorValues.colorBlueAmount);
			jsonNumEnd(key("AlphaOffset", "AO"), colorValues.colorAlphaAmount);
		break;
	}

	push('},\n');
}

function formatSymbolName(name) {
	return name.split('"').join('\\"');
}

function parseBlendMode(blend)
{
	switch (blend)
	{
		case "add": return 0;
		case "alpha": return 1;
		case "darken": return 2;
		case "difference": return 3;
		case "erase": return 4;
		case "hardLight": return 5;
		case "invert": return 6;
		case "layer": return 7;
		case "lighten": return 8;
		case "multiply": return 9;
		case "overlay": return 11;
		case "screen": return 12;
		case "subtract": return 14;
	}

	return 10; // normal
}

function hasFilters(filters)
{
	if (filters == null || filters.length <= 0)
		return false;

	var foundFilter = false;
	var i = 0;
	while (i < filters.length)
	{
		var filter = filters[i++];

		if (filter == null || filter.enabled === false) {
			continue;
		}

		switch (filter.name) {
			case "adjustColorFilter":
				if (filter.brightness != 0 || filter.hue != 0 || filter.contrast != 0 || filter.saturation != 0)
					foundFilter = true;
			break;
			case "glowFilter":
			case "blurFilter":
				if (filter.blurX > 1 || filter.blurY > 1)
					foundFilter = true;
			break;
			case "dropShadowFilter":
			case "bevelFilter":
			case "gradientBevelFilter":
			case "gradientGlowFilter":
				foundFilter = true;
			break;
		}

		if (foundFilter)
			break;
	}

	return foundFilter;
}

function parseFilters(filters)
{
	jsonArray(key("filters", "F"));
	var n = key("name", "N");

	var i = 0;
	while (i < filters.length)
	{
		var filter = filters[i];
		push('{\n');

		switch (filter.name) {
			case "adjustColorFilter":
				jsonStr(n, key("adjustColorFilter", "ACF"));
				jsonVar(key("brightness", "BRT"), filter.brightness);
				jsonVar(key("hue", "H"), filter.hue);
				jsonVar(key("contrast", "CT"), filter.contrast);
				jsonVarEnd(key("saturation", "SAT"), filter.saturation);
			break;
			case "bevelFilter":
				jsonStr(n, key("bevelFilter", "BF"));
				jsonVar(key("blurX", "BLX"), rValue(filter.blurX));
				jsonVar(key("blurY", "BLY"), rValue(filter.blurY));
				jsonVar(key("distance", "D"), filter.distance);
				jsonVar(key("knockout", "KK"), filter.knockout);
				jsonStr(key("type", "TP"), filter.type);
				jsonVar(key("strength", "STR"), filter.strength);
				jsonVar(key("angle", "A"), filter.angle);
				jsonStr(key("shadowColor", "SC"), filter.shadowColor);
				jsonStr(key("highlightColor", "HC"), filter.highlightColor);
				jsonVarEnd(key("quality", "Q"), parseQuality(filter.quality));
			break;
			case "blurFilter":
				jsonStr(n, key("blurFilter", "BLF"));
				jsonVar(key("blurX", "BLX"), rValue(filter.blurX));
				jsonVar(key("blurY", "BLY"), rValue(filter.blurY));
				jsonVarEnd(key("quality", "Q"), parseQuality(filter.quality));
			break;
			case "dropShadowFilter":
				jsonStr(n, key("dropShadowFilter", "DSF"));
				jsonVar(key("blurX", "BLX"), rValue(filter.blurX));
				jsonVar(key("blurY", "BLY"), rValue(filter.blurY));
				jsonVar(key("distance", "D"), filter.distance);
				jsonVar(key("knockout", "KK"), filter.knockout);
				jsonVar(key("inner", "IN"), filter.inner);
				jsonVar(key("hideObject", "HO"), filter.hideObject);
				jsonVar(key("strength", "STR"), filter.strength);
				jsonVar(key("angle", "A"), filter.angle);
				jsonStr(key("color", "C"), filter.color);
				jsonVarEnd(key("quality", "Q"), parseQuality(filter.quality));
			break;
			case "glowFilter":
				jsonStr(n, key("glowFilter", "GF"));
				jsonVar(key("blurX", "BLX"), rValue(filter.blurX));
				jsonVar(key("blurY", "BLY"), rValue(filter.blurY));
				jsonVar(key("inner", "IN"), filter.inner);
				jsonVar(key("knockout", "KK"), filter.knockout);
				jsonVar(key("strength", "STR"), filter.strength);
				jsonStr(key("color", "C"), filter.color);
				jsonVarEnd(key("quality", "Q"), parseQuality(filter.quality));
			break;
			case "gradientBevelFilter":
				jsonStr(n, key("gradientBevelFilter", "GBF"));
				jsonVar(key("blurX", "BLX"), rValue(filter.blurX));
				jsonVar(key("blurY", "BLY"), rValue(filter.blurY));
				jsonVar(key("distance", "D"), filter.distance);
				jsonVar(key("knockout", "KK"), filter.knockout);
				jsonStr(key("type", "TP"), filter.type);
				jsonVar(key("strength", "STR"), filter.strength);
				jsonVar(key("angle", "A"), filter.angle);
				parseGradientEntries(filter.colorArray, filter.posArray);
				jsonVarEnd(key("quality", "Q"), parseQuality(filter.quality));
			break;
			case "gradientGlowFilter":
				jsonStr(n, key("gradientGlowFilter", "GGF"));
				jsonVar(key("blurX", "BLX"), rValue(filter.blurX));
				jsonVar(key("blurY", "BLY"), rValue(filter.blurY));
				jsonVar(key("inner", "IN"), filter.inner);
				jsonVar(key("knockout", "KK"), filter.knockout);
				jsonVar(key("strength", "STR"), filter.strength);
				jsonStr(key("type", "TP"), filter.type);
				parseGradientEntries(filter.colorArray, filter.posArray);
				jsonVarEnd(key("quality", "Q"), parseQuality(filter.quality));
			break;
		}

		push((i < filters.length - 1) ? '},' : '}\n');
		i++;
	}

	push(']\n');
}

function parseGradientEntries(colorArray, posArray)
{
	jsonArray(key("GradientEntries","GE"));

	var ge = 0;
	while (ge < colorArray.length) {
		var color = colorArray[ge];
		var ratio = posArray[ge] / 255;
		var alpha = 1.0;
		ge++;

		if (String(color).length == 9) {
			alpha = parseInt(String(color).slice(-3)) / 255;
			color = String(color).slice(0, -2);
		}

		push('{\n');
		jsonStr(key("color", "C"), color);
		jsonVar(key("ratio", "R"), ratio);
		jsonVarEnd(key("alpha", "A"), alpha);
		push(ge < colorArray.length ? '},\n' : '}\n');
	}

	push('],\n');
}

function makeMatrix(a, b, c, d, tx, ty) { return {a: a, b: b, c: c, d: d, tx: tx, ty: ty} }
function cloneMatrix(mat) { return makeMatrix(mat.a, mat.b, mat.c, mat.d, mat.tx, mat.ty); }
function copyMatrix(m1, m2) {
	m1.a = m2.a;
	m1.b = m2.b;
	m1.c = m2.c;
	m1.d = m2.d;
	m1.tx = m2.tx;
	m1.ty = m2.ty;
}

function parseMatrix(m, doConcat)
{
	// Concat the matrix
	if (doConcat)
	{
		if (bakedTweens && curTweenMatrix != null)
			m = fl.Math.concatMatrix(m, curTweenMatrix);

		if (curFrameMatrix != null)
			m = fl.Math.concatMatrix(m, curFrameMatrix);
	}
	
	return "[" +
	rValue(m.a) + "," + rValue(m.b) + "," + rValue(m.c) + "," +
	rValue(m.d) + "," + rValue(m.tx) + "," + rValue(m.ty) +
	"]";
}

function parseMatrix3D(m) {
	return "[" +
	m.m00 + "," + m.m01 + "," + m.m02 + "," + m.m03 + "," +
	m.m10 + "," + m.m11 + "," + m.m12 + "," + m.m13 + "," +
	m.m20 + "," + m.m21 + "," + m.m22 + "," + m.m23 + "," +
	m.m30 + "," + m.m31 + "," + m.m32 + "," + m.m33 +
	"]";
}

function parseArray(array) {
	return '["' + array.join('","') +'"]';
}

function parseQuality(quality) {
	if (quality == "low") return 1;
	if (quality == "medium") return 2;
	return 3;
}

function formatLimbName(numStr) {
    var i = 0;
    while (i < numStr.length && numStr[i] === '0') {
		i++;
    }
    return i === numStr.length ? "0" : numStr.slice(i);
}

function findItem(name) {
	if (lib.itemExists(name))
		return lib.items[lib.findItemIndex(name)];

	trace("Item not found: " + name);
	return null;
}

function key(normal, optimized) 	{ return optimizeJson ? optimized : normal; }
function jsonVarEnd(name, value)	{ push('"' + name + '":' + value + '\n'); }
function jsonVar(name, value)		{ push('"' + name + '":' + value + ',\n'); }
function jsonStrEnd(name, value)	{ push('"' + name + '":"' + value + '"\n'); }
function jsonStr(name, value)		{ push('"' + name + '":"' + value + '",\n'); }
function jsonArray(name)			{ push('"' + name + '":[\n'); }
function jsonHeader(name)			{ push('"' + name + '":{\n'); }

function jsonNumEnd(name, value) { jsonVarEnd(name, rValue(value)); }
function jsonNum(name, value) { jsonVar(name, rValue(value)); }
function rValue(value) {
	return isNaN(value) ? 1 : parseFloat(value.toFixed(3));
}

function jsonVarChained(name, value) { push('"' + name + '":' + value + ','); }
function jsonNumChained(name, value) { jsonVarChained(name, rValue(value)); }

function measure(func)
{
	if (Date == null || Date.now == null) {
		func();
		return;
	}
	
	var last = Date.now();
	func();
	trace("" + ((Date.now() - last) / 1000) + "s");
}

function traceFields(value, makeNewLines)
{
	var traceCrap = "";
	for (var field in value)
	{
		if (field == "brightness" || field == "tintColor" || field == "tintPercent" || field == "lineType")
			continue;

		traceCrap += field + ": " + value[field] + ", ";
		if (makeNewLines)
			traceCrap += "\n";
	}
	trace(traceCrap);
	return traceCrap;
}

function isArray(value)
{
	return value.push != undefined;
}

// I have no idea why jsfl corrupts Math.min and Math.max, sooooo yeah
function min(a, b) {
	return (a < b) ? a : b;
}

function max(a, b) {
	return (a > b) ? a : b;
}

var jsonQueue = undefined;
var curJson = undefined;

function initJson()
{
	if (jsonQueue == null)
		jsonQueue = [];

	jsonQueue.push(curJson);
	curJson = [];
}

function closeJson()
{
	var result = curJson != undefined ? curJson.join("") : "";
	curJson = jsonQueue.pop();
	return result;
}

function push(data)
{
	curJson.push(data);
}

function removeTrail(trail, separator)
{
	if (separator == null)
		separator = "\n";
	curJson[curJson.length -1] = curJson[curJson.length -1].slice(0, -trail) + separator;
}

// not sure if this is 100% accurate, but its good enough
// some stuff stolen from flxanimate lol
function customEase(from, to, r, points)
{
	r = max(0, min(1, r));

	var p0 = points[0];
	var p1 = points[1];
	var p2 = points[2];
	var p3 = points[3];

	function bezier(t) {
		var u = 1 - t;
		var tt = t * t;
		var uu = u * u;
		var uuu = uu * u;
		var ttt = tt * t;
		var ttu = 3 * tt * u;
		var utt = 3 * t * uu;

		var x = uuu * p0.x + utt * p1.x + ttu * p2.x + ttt * p3.x;
		var y = uuu * p0.y + utt * p1.y + ttu * p2.y + ttt * p3.y;
		return {x: x, y: y};
	}

	var tMin = 0, tMax = 1, t, precision = 0.001;
	while (tMax - tMin > precision)
	{
		t = (tMin + tMax) / 2;
		
		var point = bezier(t);
		if (point.x < r)	tMin = t;
		else 				tMax = t;
    }

    var easedPoint = bezier((tMin + tMax) / 2);
    var ease = easedPoint.y;

    return from + ease * (to - from);
}

function xmlToObject(__xml)
{
    var xmlData = new XML(String(__xml));
    return xmlNode(xmlData);
}

function xmlNode(xml)
{
	var obj = {};

	var at = 0;
	var attributes = xml.attributes();
	while (at < atrib.length())
	{
		var attribute = attributes[at++];
		obj[attribute.name()] = attribute.toString();
	}

	var j = 0;
	var children = xml.children();
	while (j < children.length())
	{
		var child = children[j++];
		var childName = child.name();

		if (obj[childName] == undefined) // Basic value
		{
			obj[childName] = xmlNode(child);
		}
		else if (isArray(obj[childName])) // Repeated value
		{
			obj[childName].push(xmlNode(child));
		}
		else // Start of repeated value
		{
			obj[childName] = [obj[childName], xmlNode(child)];
		}
	}

	return obj;
}

// copy pasted from haxe lol
function isSpace(s, pos) {
	if (s.length === 0 || pos < 0 || pos >= s.length)
		return false;
	var c = s.charCodeAt(pos);
	return (c > 8 && c < 14) || c === 32;
}

function rtrim(s) {
	var l = s.length;
	var r = 0;
	while (r < l && isSpace(s, l - r - 1))
		r++;
	return (r > 0) ? s.substring(0, l - r) : s;
}

function writeFile(path, content)
{
	if (FLfile.exists(path))
		FLfile.remove(path);

	FLfile.write(path, content);
}

function renameFile(path, newPath)
{
	FLfile.copy(path, newPath);
	FLfile.remove(path);
}

function legacySpritesheet(shapeLength, sheetItem)
{
	var tl = doc.getTimeline();
	tl.currentLayer = 0;
	tl.currentFrame = 0;

	var i = 0;
	while (i < shapeLength) {
		TEMP_TIMELINE.copyFrames(i++);
		
		if (i != 0) {
			var index = tl.addNewLayer("");
			tl.setSelectedLayers(index, true);
		}
	
		tl.pasteFrames(0);
	}

	var maxRects = [];
	var sheetElements = [];
	var i = 0;
	while (i < shapeLength)
	{
		var elem = sheetItem.timeline.layers[sheetItem.timeline.layers.length - 2 - i].frames[0].elements[0];
		var rect = getElementRect(elem);
		
		sheetElements.push(elem);
		maxRects.push({x: rect.left, y: rect.top, width: (rect.right - rect.left), height: (rect.bottom - rect.top)});
		i++;
	}

	var maxSize = min(max(maxSheetWidth, maxSheetHeight), (flversion < 10) ? 2880 : 8192);

	// TODO: add basic algorithm
	var maxRectsResult = MaxRects.pack(maxRects, maxSize, maxSize, max(ShpPad, 1),
	{
		border: 0,//max(BrdPad, 1),
		allowRotation: allowRotation && !bakedAFilter
	});

	var i = 0;
	var trimWidth = 0;
	var trimHeight = 0;
	while (i < maxRectsResult.length)
	{
		var rect = maxRectsResult[i];
		rect.x = Math.floor(rect.x);
		rect.y = Math.floor(rect.y);
		rect.width = Math.floor(rect.width);
		rect.height = Math.floor(rect.height);

		trimWidth = max(trimWidth, rect.x + rect.width);
		trimHeight = max(trimHeight, rect.y + rect.height);

		// position the element
		var elem = sheetElements[i];

		doc.selectNone();
		var selectionArray = new Array(1);
		selectionArray[0] = elem;
		fl.getDocumentDOM().selection = selectionArray;

		if (rect.isRotated) {
			doc.rotateSelection(90);
			fl.getDocumentDOM().selection = selectionArray;

			var mat = elem.matrix;
			var degrees =  Math.atan2(mat.b, mat.a) * (180 / Math.PI);

			if (degrees > 180) {
				degrees -= 360;
			} else if (degrees < -180) {
				degrees += 360;
			}

			if (degrees == 180) // what the fuck
				doc.rotateSelection(-90);
		}

		var maxRect = maxRects[i];
		var rectX = (rect.x - maxRect.x);
		var rectY = (rect.y - maxRect.y);
		
		//var matrix = elem.matrix;
		//matrix.tx += rectX;
		//matrix.ty += rectY;
		//elem.matrix = matrix;
		//elem.x += rectX;
		//elem.y += rectY;
		//doc.moveSelectionBy({x: rectX, y: rectY});
		//traceFields({left: rectX, top: rectY, right: rectX + elem.width, bottom: rectY + elem.height});
		//doc.setSelectionBounds({left: rectX, top: rectY, right: rectX + elem.width, bottom: rectY + elem.height});

		if (trimWidth <= 2880 && trimHeight <= 2880)
		{
			doc.setSelectionBounds({left: rectX, top: rectY, right: rectX + elem.width, bottom: rectY + elem.height});
		}
		else
		{
			doc.moveSelectionBy({x: rectX, y: rectY});
		}
		
		// 9c000001
		// TODO: this was supposed to be for debugging but it can be useful to make sure the size of the stage's objects is the same as the final spritemap size
		// make it work better when shape padding is improved
		//var fill = fl.getDocumentDOM().getCustomFill(); fill.color = '#9c000001';
		//fill.style = "solid"; 
		//fl.getDocumentDOM().setCustomFill(fill);
		//doc.addNewRectangle({left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height}, 0, false, true);
		
		doc.selectNone();

		i++;
	}

	initJson();
	push('{"ATLAS":{"SPRITES":[\n');

	var i = 0;
	while (i < maxRectsResult.length)
	{
		var rect = maxRectsResult[i];
		push('{"SPRITE":{"name":"' + i +
			'","x":' + rect.x + ',"y":' + rect.y +
			',"w":' + rect.width + ',"h":' + rect.height +
			',"rotated":' + rect.isRotated +
		'}},\n');
		i++;
	}

	// TODO: i think i should add an additional "border" value to spritemap limbs for shit like baked filters and fixing antialiasing issues on borders
	// otherwise it can very easily break the positioning, specially on small limbs that are supposed to get upscaled later

	removeTrail(2);
	push("]}}\n");

    return {
		width: trimWidth,
		height: trimHeight,
		json: closeJson()
    };
}
