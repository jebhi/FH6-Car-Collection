using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;

namespace FH6CollectionLauncher
{
    internal sealed class LauncherSettings
    {
        public bool AllowLan;
        public string ListenAddress = "127.0.0.1";
        public int Port = 5175;
        public bool OpenBrowser = true;
        public string GitCodeReleaseUrl = ReleaseSources.DefaultGitCodeReleaseUrl;
        public string GitHubReleaseUrl = ReleaseSources.DefaultGitHubReleaseUrl;

        public LauncherSettings Clone()
        {
            return new LauncherSettings
            {
                AllowLan = AllowLan,
                ListenAddress = ListenAddress,
                Port = Port,
                OpenBrowser = OpenBrowser,
                GitCodeReleaseUrl = GitCodeReleaseUrl,
                GitHubReleaseUrl = GitHubReleaseUrl
            };
        }

        public static bool TryValidate(LauncherSettings settings, out string message)
        {
            message = null;
            if (settings == null)
            {
                message = "启动设置无效。";
                return false;
            }

            if (settings.Port < 1024 || settings.Port > 65535)
            {
                message = "端口必须在 1024 到 65535 之间。";
                return false;
            }

            IPAddress address;
            if (!IPAddress.TryParse(settings.ListenAddress, out address) || address.AddressFamily != AddressFamily.InterNetwork)
            {
                message = "监听地址必须是有效的 IPv4 地址。";
                return false;
            }

            if (settings.AllowLan && !address.Equals(IPAddress.Any))
            {
                message = "开启局域网访问时，监听地址应为 0.0.0.0。";
                return false;
            }

            if (!settings.AllowLan && !IPAddress.IsLoopback(address))
            {
                message = "仅本机访问时，监听地址必须是 127.x.x.x 回环地址。";
                return false;
            }

            return true;
        }
    }

    internal static class ReleaseSources
    {
        public const string CurrentVersion = "1.0.5";
        public const string DefaultGitCodeReleaseUrl = "https://gitcode.com/giterman/FH6-Car-Collection/-/releases";
        public const string DefaultGitHubReleaseUrl = "https://github.com/jebhi/FH6-Car-Collection/releases/latest";
        public const string GitCodeLatestReleaseApiUrl = "https://api.gitcode.com/api/v5/repos/giterman/FH6-Car-Collection/releases/latest";
        public const string GitHubLatestReleaseApiUrl = "https://api.github.com/repos/jebhi/FH6-Car-Collection/releases/latest";

        public static bool IsWebUrl(string value)
        {
            Uri uri;
            return Uri.TryCreate(value, UriKind.Absolute, out uri) &&
                (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
        }
    }

    internal static class LauncherEnvironment
    {
        private const string SingleFileCollectionVariable = "FH6_COLLECTION_PATH";
        private const string SingleFileExecutableVariable = "FH6_OUTER_EXE_PATH";

        public static string DistributionDirectory
        {
            get
            {
                string collectionPath = Environment.GetEnvironmentVariable(SingleFileCollectionVariable);
                if (!string.IsNullOrWhiteSpace(collectionPath))
                {
                    try
                    {
                        string directory = Path.GetDirectoryName(Path.GetFullPath(collectionPath));
                        if (!string.IsNullOrWhiteSpace(directory)) return directory;
                    }
                    catch
                    {
                        // Fall back to the standalone launcher's directory.
                    }
                }
                return Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory);
            }
        }

        public static bool IsSingleFileHost
        {
            get { return !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(SingleFileCollectionVariable)); }
        }

        public static string DistributionExecutablePath
        {
            get
            {
                string outerExecutable = Environment.GetEnvironmentVariable(SingleFileExecutableVariable);
                if (!string.IsNullOrWhiteSpace(outerExecutable))
                {
                    try
                    {
                        string fullPath = Path.GetFullPath(outerExecutable);
                        if (File.Exists(fullPath)) return fullPath;
                    }
                    catch
                    {
                        // Fall back to the currently running launcher.
                    }
                }
                return Path.GetFullPath(Application.ExecutablePath);
            }
        }
    }

    internal sealed class UpdatePackage
    {
        public Version Version;
        public string TagName;
        public string AssetName;
        public string DownloadUrl;
        public long Size;
        public string Sha256;
        public string SourceName;
        public UpdatePackage FallbackPackage;
    }

    internal static class UpdateManager
    {
        public static async Task<UpdatePackage> CheckLatestAsync(LauncherSettings settings)
        {
            UpdatePackage gitCodePackage = await TryCheckReleaseAsync(ReleaseSources.GitCodeLatestReleaseApiUrl, false, "GitCode");
            UpdatePackage githubPackage = await TryCheckReleaseAsync(ReleaseSources.GitHubLatestReleaseApiUrl, true, "GitHub");

            bool gitCodeIsNewer = gitCodePackage != null && IsNewer(gitCodePackage.Version);
            bool githubIsNewer = githubPackage != null && IsNewer(githubPackage.Version);
            if (gitCodeIsNewer && (!githubIsNewer || gitCodePackage.Version.CompareTo(githubPackage.Version) >= 0))
            {
                if (githubIsNewer && gitCodePackage.Version.Equals(githubPackage.Version))
                {
                    gitCodePackage.FallbackPackage = githubPackage;
                }
                return gitCodePackage;
            }
            return githubIsNewer ? githubPackage : null;
        }

        private static async Task<UpdatePackage> TryCheckReleaseAsync(string url, bool githubApi, string sourceName)
        {
            try
            {
                string json = await DownloadStringAsync(url, githubApi);
                JavaScriptSerializer serializer = new JavaScriptSerializer();
                serializer.MaxJsonLength = 4000000;
                Dictionary<string, object> release = serializer.DeserializeObject(json) as Dictionary<string, object>;
                if (release == null) return null;

                string tagName = GetString(release, "tag_name");
                Version version = ParseVersion(tagName);
                object[] assets = release.ContainsKey("assets") ? release["assets"] as object[] : null;
                Dictionary<string, object> asset = FindExecutableAsset(assets);
                string assetName = GetString(asset, "name") ?? "FH6-Car-Collection-Single.exe";
                string downloadUrl = string.Equals(sourceName, "GitCode", StringComparison.Ordinal)
                    ? BuildGitCodeDownloadUrl(tagName, assetName)
                    : GetString(asset, "browser_download_url");
                if (version == null || asset == null || !IsSecureWebUrl(downloadUrl)) return null;

                return new UpdatePackage
                {
                    Version = version,
                    TagName = tagName,
                    AssetName = assetName,
                    DownloadUrl = downloadUrl,
                    Size = GetLong(asset, "size"),
                    Sha256 = NormalizeDigest(GetString(asset, "digest")) ??
                        ExtractSha256(GetString(release, "body")),
                    SourceName = sourceName
                };
            }
            catch
            {
                return null;
            }
        }

        public static async Task<string> DownloadAsync(
            UpdatePackage package,
            Action<int> reportProgress,
            Action<string> reportSource)
        {
            Exception primaryError;
            try
            {
                return await DownloadPackageAsync(package, reportProgress, reportSource);
            }
            catch (Exception error)
            {
                primaryError = error;
            }
            if (package == null || package.FallbackPackage == null) throw primaryError;
            if (reportProgress != null) reportProgress(0);

            Exception fallbackError;
            try
            {
                return await DownloadPackageAsync(package.FallbackPackage, reportProgress, reportSource);
            }
            catch (Exception error)
            {
                fallbackError = error;
            }
            throw new AggregateException(
                "GitCode 和 GitHub 更新下载均失败。",
                primaryError,
                fallbackError);
        }

        private static async Task<string> DownloadPackageAsync(
            UpdatePackage package,
            Action<int> reportProgress,
            Action<string> reportSource)
        {
            if (package == null || !IsSecureWebUrl(package.DownloadUrl)) throw new ArgumentException("更新包下载地址无效。", "package");
            if (reportSource != null) reportSource(package.SourceName);
            string directory = Path.Combine(Path.GetTempPath(), "FH6CarCollectionUpdate", package.Version.ToString());
            Directory.CreateDirectory(directory);
            string downloadPath = Path.Combine(directory, Guid.NewGuid().ToString("N") + ".exe");

            EnsureTls12();
            using (WebClient client = new WebClient())
            {
                client.Headers[HttpRequestHeader.UserAgent] = "FH6-Car-Collection-Updater/" + ReleaseSources.CurrentVersion;
                client.DownloadProgressChanged += delegate(object sender, DownloadProgressChangedEventArgs eventArgs)
                {
                    if (reportProgress != null) reportProgress(Math.Max(0, Math.Min(100, eventArgs.ProgressPercentage)));
                };
                await client.DownloadFileTaskAsync(new Uri(package.DownloadUrl), downloadPath);
            }

            FileInfo file = new FileInfo(downloadPath);
            if (!file.Exists || file.Length < 1024 * 1024) throw new InvalidDataException("下载的更新文件大小异常。");
            if (package.Size > 0 && file.Length != package.Size) throw new InvalidDataException("更新文件大小与 Release 信息不一致。");
            using (FileStream stream = File.OpenRead(downloadPath))
            {
                if (stream.ReadByte() != 'M' || stream.ReadByte() != 'Z') throw new InvalidDataException("下载文件不是有效的 Windows EXE。");
            }
            if (!string.IsNullOrWhiteSpace(package.Sha256))
            {
                string actualHash;
                using (SHA256 sha256 = SHA256.Create())
                using (FileStream stream = File.OpenRead(downloadPath))
                {
                    actualHash = BitConverter.ToString(sha256.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
                }
                if (!string.Equals(actualHash, package.Sha256, StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidDataException("更新文件的 SHA-256 校验失败。");
                }
            }
            if (reportProgress != null) reportProgress(100);
            return downloadPath;
        }

        public static void StartReplacement(string downloadedPath)
        {
            string source = Path.GetFullPath(downloadedPath);
            string target = LauncherEnvironment.DistributionExecutablePath;
            if (!File.Exists(source)) throw new FileNotFoundException("找不到已下载的更新文件。", source);
            if (!File.Exists(target)) throw new FileNotFoundException("找不到当前启动器 EXE。", target);
            if (string.Equals(source, target, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidOperationException("更新文件路径与当前启动器相同，已停止替换以避免损坏文件。");
            }

            int processId = Process.GetCurrentProcess().Id;
            string script =
                "$ErrorActionPreference='Stop';" +
                "Wait-Process -Id " + processId.ToString(CultureInfo.InvariantCulture) + " -ErrorAction SilentlyContinue;" +
                "$source=" + QuotePowerShell(source) + ";" +
                "$target=" + QuotePowerShell(target) + ";" +
                "$sourceHash=(Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash;" +
                "$replaced=$false;" +
                "for($attempt=0;$attempt -lt 20;$attempt++){" +
                    "try{" +
                        "Copy-Item -LiteralPath $source -Destination $target -Force;" +
                        "if((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -eq $sourceHash){$replaced=$true;break}" +
                    "}catch{}" +
                    "Start-Sleep -Milliseconds 250;" +
                "}" +
                "if(-not $replaced){throw '无法确认更新文件已替换到目标路径。'};" +
                "Start-Process -FilePath $target -WorkingDirectory (Split-Path -Parent $target);";
            string encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(script));
            ProcessStartInfo startInfo = new ProcessStartInfo();
            startInfo.FileName = "powershell.exe";
            startInfo.Arguments = "-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand " + encoded;
            startInfo.UseShellExecute = false;
            startInfo.CreateNoWindow = true;
            if (Process.Start(startInfo) == null) throw new InvalidOperationException("无法启动更新替换程序。");
        }

        private static async Task<string> DownloadStringAsync(string url, bool githubApi)
        {
            EnsureTls12();
            using (WebClient client = new WebClient())
            {
                client.Encoding = Encoding.UTF8;
                client.Headers[HttpRequestHeader.UserAgent] = "FH6-Car-Collection-Updater/" + ReleaseSources.CurrentVersion;
                if (githubApi) client.Headers[HttpRequestHeader.Accept] = "application/vnd.github+json";
                return await client.DownloadStringTaskAsync(new Uri(url));
            }
        }

        private static void EnsureTls12()
        {
            ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072;
        }

        private static Dictionary<string, object> FindExecutableAsset(object[] assets)
        {
            if (assets == null) return null;
            IEnumerable<Dictionary<string, object>> values = assets.OfType<Dictionary<string, object>>();
            Dictionary<string, object> single = values.FirstOrDefault(item =>
            {
                string name = GetString(item, "name") ?? "";
                return name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && name.IndexOf("Single", StringComparison.OrdinalIgnoreCase) >= 0;
            });
            return single ?? values.FirstOrDefault(item => (GetString(item, "name") ?? "").EndsWith(".exe", StringComparison.OrdinalIgnoreCase));
        }

        private static bool IsNewer(Version version)
        {
            Version current = ParseVersion(ReleaseSources.CurrentVersion) ?? new Version(0, 0);
            return version != null && version.CompareTo(current) > 0;
        }

        private static Version ParseVersion(string value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            string text = value.Trim().TrimStart('v', 'V');
            int suffix = text.IndexOfAny(new[] { '-', '+' });
            if (suffix >= 0) text = text.Substring(0, suffix);
            Version version;
            return Version.TryParse(text, out version) ? version : null;
        }

        private static bool IsSecureWebUrl(string value)
        {
            Uri uri;
            return Uri.TryCreate(value, UriKind.Absolute, out uri) && uri.Scheme == Uri.UriSchemeHttps;
        }

        private static string BuildGitCodeDownloadUrl(string tagName, string assetName)
        {
            return "https://api.gitcode.com/api/v5/repos/giterman/FH6-Car-Collection/releases/" +
                Uri.EscapeDataString(tagName ?? "") +
                "/attach_files/" +
                Uri.EscapeDataString(assetName ?? "") +
                "/download";
        }

        private static string ExtractSha256(string value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            foreach (string token in value.Split(new[] { ' ', '\t', '\r', '\n', ':', '`' }, StringSplitOptions.RemoveEmptyEntries))
            {
                string digest = NormalizeDigest(token);
                if (digest != null) return digest;
            }
            return null;
        }

        private static string GetString(Dictionary<string, object> value, string key)
        {
            object item;
            return value != null && value.TryGetValue(key, out item) && item != null
                ? Convert.ToString(item, CultureInfo.InvariantCulture)
                : null;
        }

        private static long GetLong(Dictionary<string, object> value, string key)
        {
            object item;
            if (value == null || !value.TryGetValue(key, out item) || item == null) return 0;
            try { return Convert.ToInt64(item, CultureInfo.InvariantCulture); }
            catch { return 0; }
        }

        private static string QuotePowerShell(string value)
        {
            return "'" + value.Replace("'", "''") + "'";
        }

        private static string NormalizeDigest(string value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            string digest = value.Trim();
            int separator = digest.IndexOf(':');
            if (separator >= 0) digest = digest.Substring(separator + 1);
            return digest.Length == 64 && digest.All(Uri.IsHexDigit) ? digest.ToLowerInvariant() : null;
        }
    }

    internal static class DataDirectoryLocator
    {
        private const string LocatorFileName = "launcher-data-location.txt";

        private static string LocatorPath
        {
            get
            {
                return Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "FH6CarCollection",
                    LocatorFileName);
            }
        }

        public static bool TryLoad(out string dataDirectory)
        {
            dataDirectory = null;
            try
            {
                if (!File.Exists(LocatorPath)) return false;
                string value = File.ReadAllText(LocatorPath, Encoding.UTF8).Trim();
                if (string.IsNullOrWhiteSpace(value)) return false;
                dataDirectory = Path.GetFullPath(value);
                return true;
            }
            catch
            {
                return false;
            }
        }

        public static void Save(string dataDirectory)
        {
            string parent = Path.GetDirectoryName(LocatorPath);
            if (!Directory.Exists(parent)) Directory.CreateDirectory(parent);
            File.WriteAllText(LocatorPath, Path.GetFullPath(dataDirectory) + Environment.NewLine, new UTF8Encoding(false));
        }
    }

    internal sealed class UserDataStore
    {
        public const string DataFileName = "fh6-user-data.json";
        private const int MaxJsonBytes = 4000000;
        private readonly object dataGate = new object();
        private readonly JavaScriptSerializer serializer = new JavaScriptSerializer();
        private readonly string dataPath;
        private readonly bool ephemeral;
        private Dictionary<string, object> document;

        private UserDataStore(string directory, bool useMemory)
        {
            ephemeral = useMemory;
            dataPath = useMemory ? null : Path.Combine(Path.GetFullPath(directory), DataFileName);
            serializer.MaxJsonLength = MaxJsonBytes;
            document = CreateEmptyDocument();
        }

        public string DataDirectory
        {
            get { return dataPath == null ? null : Path.GetDirectoryName(dataPath); }
        }

        public string DataPath
        {
            get { return dataPath; }
        }

        public static UserDataStore Open(string dataDirectory, string legacyDirectory)
        {
            if (string.IsNullOrWhiteSpace(dataDirectory)) throw new ArgumentException("个人数据目录不能为空。", "dataDirectory");
            Directory.CreateDirectory(dataDirectory);
            UserDataStore store = new UserDataStore(dataDirectory, false);
            store.LoadAndMigrate(legacyDirectory);
            return store;
        }

        public static UserDataStore CreateEphemeral()
        {
            return new UserDataStore(null, true);
        }

        public LauncherSettings LoadSettings()
        {
            lock (dataGate)
            {
                Dictionary<string, object> values = GetDictionary(document, "settings") ?? new Dictionary<string, object>();
                LauncherSettings settings = new LauncherSettings();
                settings.AllowLan = GetBoolean(values, "allowLan", false);
                settings.OpenBrowser = GetBoolean(values, "openBrowser", true);
                settings.Port = GetInteger(values, "port", 5175);
                settings.ListenAddress = GetString(values, "listenAddress");
                settings.GitCodeReleaseUrl = GetString(values, "gitCodeReleaseUrl");
                settings.GitHubReleaseUrl = GetString(values, "githubReleaseUrl");

                if (string.IsNullOrWhiteSpace(settings.ListenAddress))
                {
                    settings.ListenAddress = settings.AllowLan ? "0.0.0.0" : "127.0.0.1";
                }
                if (string.IsNullOrWhiteSpace(settings.GitCodeReleaseUrl))
                {
                    settings.GitCodeReleaseUrl = ReleaseSources.DefaultGitCodeReleaseUrl;
                }
                if (!ReleaseSources.IsWebUrl(settings.GitHubReleaseUrl))
                {
                    settings.GitHubReleaseUrl = ReleaseSources.DefaultGitHubReleaseUrl;
                }

                string validationMessage;
                if (!LauncherSettings.TryValidate(settings, out validationMessage))
                {
                    settings.ListenAddress = settings.AllowLan ? "0.0.0.0" : "127.0.0.1";
                    settings.Port = 5175;
                }
                return settings;
            }
        }

        public void SaveSettings(LauncherSettings settings)
        {
            string validationMessage;
            if (!LauncherSettings.TryValidate(settings, out validationMessage)) throw new ArgumentException(validationMessage);

            lock (dataGate)
            {
                object previous;
                bool hadPrevious = document.TryGetValue("settings", out previous);
                document["settings"] = ToSettingsDictionary(settings);
                try
                {
                    SaveDocument();
                }
                catch
                {
                    if (hadPrevious) document["settings"] = previous;
                    else document.Remove("settings");
                    throw;
                }
            }
        }

        public string GetCollectionJson()
        {
            lock (dataGate)
            {
                return serializer.Serialize(GetDictionary(document, "collection") ?? EmptyCollection());
            }
        }

        public string MergeCollectionJson(string incomingJson)
        {
            lock (dataGate)
            {
                Dictionary<string, object> incoming;
                try
                {
                    incoming = serializer.DeserializeObject(incomingJson) as Dictionary<string, object>;
                }
                catch (Exception)
                {
                    throw new ArgumentException("收藏 JSON 格式无效。");
                }

                if (incoming == null || GetDictionary(incoming, "cars") == null)
                {
                    throw new ArgumentException("收藏数据缺少 cars 字段。");
                }

                Dictionary<string, object> previous = GetDictionary(document, "collection") ?? EmptyCollection();
                Dictionary<string, object> merged = MergeCollections(previous, incoming);
                document["collection"] = merged;
                try
                {
                    SaveDocument();
                }
                catch
                {
                    document["collection"] = previous;
                    throw;
                }
                return serializer.Serialize(merged);
            }
        }

        private void LoadAndMigrate(string legacyDirectory)
        {
            lock (dataGate)
            {
                bool changed = false;
                if (File.Exists(dataPath))
                {
                    document = ReadDocumentWithBackup(dataPath);
                    if (GetDictionary(document, "collection") == null && GetDictionary(document, "cars") != null)
                    {
                        Dictionary<string, object> legacyShape = document;
                        document = CreateEmptyDocument();
                        document["collection"] = legacyShape;
                        changed = true;
                    }
                }
                else
                {
                    document = CreateEmptyDocument();
                    changed = true;
                }

                Dictionary<string, object> settings = GetDictionary(document, "settings");
                if (settings == null)
                {
                    settings = new Dictionary<string, object>();
                    document["settings"] = settings;
                    changed = true;
                }
                if (GetDictionary(document, "collection") == null)
                {
                    document["collection"] = EmptyCollection();
                    changed = true;
                }

                if (!GetBoolean(document, "legacyMigrated", false))
                {
                    ImportLegacyFiles(legacyDirectory, settings);
                    document["legacyMigrated"] = true;
                    changed = true;
                }

                changed = EnsureSettingDefaults(settings) || changed;
                if (GetInteger(document, "schemaVersion", 0) != 1)
                {
                    document["schemaVersion"] = 1;
                    changed = true;
                }
                if (changed) SaveDocument();
            }
        }

        private void ImportLegacyFiles(string legacyDirectory, Dictionary<string, object> settings)
        {
            ImportLegacyDirectory(DataDirectory, settings);
            if (!string.IsNullOrWhiteSpace(legacyDirectory) &&
                !string.Equals(Path.GetFullPath(legacyDirectory), Path.GetFullPath(DataDirectory), StringComparison.OrdinalIgnoreCase))
            {
                ImportLegacyDirectory(legacyDirectory, settings);
            }
        }

        private void ImportLegacyDirectory(string directory, Dictionary<string, object> settings)
        {
            if (string.IsNullOrWhiteSpace(directory)) return;
            string legacySettingsPath = Path.Combine(directory, "launcher-settings.json");
            string legacyCollectionPath = Path.Combine(directory, "portable-collection.json");

            Dictionary<string, object> legacySettings = TryReadDictionary(legacySettingsPath);
            if (legacySettings != null)
            {
                CopyIfMissing(legacySettings, settings, "allowLan");
                CopyIfMissing(legacySettings, settings, "port");
                CopyIfMissing(legacySettings, settings, "openBrowser");
                CopyIfMissing(legacySettings, settings, "listenAddress");
            }

            Dictionary<string, object> legacyCollection = TryReadDictionary(legacyCollectionPath);
            if (legacyCollection != null && GetDictionary(legacyCollection, "cars") != null)
            {
                document["collection"] = MergeCollections(
                    GetDictionary(document, "collection") ?? EmptyCollection(),
                    legacyCollection);
            }
        }

        private Dictionary<string, object> ReadDocumentWithBackup(string path)
        {
            Dictionary<string, object> value = TryReadDictionary(path);
            if (value != null) return value;

            value = TryReadDictionary(path + ".bak");
            if (value != null) return value;
            throw new InvalidDataException("个人数据文件无法读取，且没有可用备份：\n" + path);
        }

        private Dictionary<string, object> TryReadDictionary(string path)
        {
            try
            {
                if (!File.Exists(path)) return null;
                FileInfo file = new FileInfo(path);
                if (file.Length > MaxJsonBytes) return null;
                return serializer.DeserializeObject(File.ReadAllText(path, Encoding.UTF8)) as Dictionary<string, object>;
            }
            catch
            {
                return null;
            }
        }

        private void SaveDocument()
        {
            if (ephemeral) return;
            string json = serializer.Serialize(document) + Environment.NewLine;
            string temporaryPath = dataPath + ".tmp-" + Guid.NewGuid().ToString("N");
            File.WriteAllText(temporaryPath, json, new UTF8Encoding(false));
            if (File.Exists(dataPath))
            {
                File.Replace(temporaryPath, dataPath, dataPath + ".bak", true);
            }
            else
            {
                File.Move(temporaryPath, dataPath);
            }
        }

        private static Dictionary<string, object> CreateEmptyDocument()
        {
            return new Dictionary<string, object>
            {
                { "schemaVersion", 1 },
                { "legacyMigrated", false },
                { "settings", new Dictionary<string, object>() },
                { "collection", EmptyCollection() }
            };
        }

        private static Dictionary<string, object> ToSettingsDictionary(LauncherSettings settings)
        {
            return new Dictionary<string, object>
            {
                { "allowLan", settings.AllowLan },
                { "listenAddress", settings.ListenAddress },
                { "port", settings.Port },
                { "openBrowser", settings.OpenBrowser },
                { "gitCodeReleaseUrl", settings.GitCodeReleaseUrl ?? "" },
                { "githubReleaseUrl", settings.GitHubReleaseUrl ?? ReleaseSources.DefaultGitHubReleaseUrl }
            };
        }

        private static bool EnsureSettingDefaults(Dictionary<string, object> settings)
        {
            bool changed = false;
            bool allowLan = GetBoolean(settings, "allowLan", false);
            if (!settings.ContainsKey("allowLan")) { settings["allowLan"] = false; changed = true; }
            if (!settings.ContainsKey("listenAddress")) { settings["listenAddress"] = allowLan ? "0.0.0.0" : "127.0.0.1"; changed = true; }
            if (!settings.ContainsKey("port")) { settings["port"] = 5175; changed = true; }
            if (!settings.ContainsKey("openBrowser")) { settings["openBrowser"] = true; changed = true; }
            if (!settings.ContainsKey("gitCodeReleaseUrl")) { settings["gitCodeReleaseUrl"] = ReleaseSources.DefaultGitCodeReleaseUrl; changed = true; }
            if (!settings.ContainsKey("githubReleaseUrl")) { settings["githubReleaseUrl"] = ReleaseSources.DefaultGitHubReleaseUrl; changed = true; }
            return changed;
        }

        private static void CopyIfMissing(Dictionary<string, object> source, Dictionary<string, object> destination, string key)
        {
            object value;
            if (!destination.ContainsKey(key) && source.TryGetValue(key, out value)) destination[key] = value;
        }

        private static Dictionary<string, object> MergeCollections(Dictionary<string, object> current, Dictionary<string, object> incoming)
        {
            Dictionary<string, object> currentCars = GetDictionary(current, "cars") ?? new Dictionary<string, object>();
            Dictionary<string, object> incomingCars = GetDictionary(incoming, "cars") ?? new Dictionary<string, object>();
            Dictionary<string, object> cars = new Dictionary<string, object>();
            foreach (string id in currentCars.Keys.Concat(incomingCars.Keys).Distinct())
            {
                object currentCar;
                object incomingCar;
                bool hasCurrent = currentCars.TryGetValue(id, out currentCar);
                bool hasIncoming = incomingCars.TryGetValue(id, out incomingCar);
                if (!hasCurrent) cars[id] = incomingCar;
                else if (!hasIncoming) cars[id] = currentCar;
                else
                {
                    long currentTime = GetEntryTimestamp(currentCar, GetString(current, "updatedAt"));
                    long incomingTime = GetEntryTimestamp(incomingCar, GetString(incoming, "updatedAt"));
                    cars[id] = incomingTime >= currentTime ? incomingCar : currentCar;
                }
            }

            string currentUpdated = GetString(current, "updatedAt");
            string incomingUpdated = GetString(incoming, "updatedAt");
            return new Dictionary<string, object>
            {
                { "version", Math.Max(GetInteger(current, "version", 1), GetInteger(incoming, "version", 1)) },
                { "updatedAt", ParseTimestamp(incomingUpdated) >= ParseTimestamp(currentUpdated) ? (object)incomingUpdated : currentUpdated },
                { "cars", cars }
            };
        }

        private static Dictionary<string, object> EmptyCollection()
        {
            return new Dictionary<string, object>
            {
                { "version", 1 },
                { "updatedAt", null },
                { "cars", new Dictionary<string, object>() }
            };
        }

        private static Dictionary<string, object> GetDictionary(Dictionary<string, object> value, string key)
        {
            object item;
            return value != null && value.TryGetValue(key, out item) ? item as Dictionary<string, object> : null;
        }

        private static string GetString(Dictionary<string, object> value, string key)
        {
            object item;
            return value != null && value.TryGetValue(key, out item) && item != null
                ? Convert.ToString(item, CultureInfo.InvariantCulture)
                : null;
        }

        private static bool GetBoolean(Dictionary<string, object> value, string key, bool fallback)
        {
            object item;
            if (value == null || !value.TryGetValue(key, out item) || item == null) return fallback;
            bool result;
            return bool.TryParse(Convert.ToString(item, CultureInfo.InvariantCulture), out result) ? result : fallback;
        }

        private static int GetInteger(Dictionary<string, object> value, string key, int fallback)
        {
            int result;
            string text = GetString(value, key);
            return int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out result) ? result : fallback;
        }

        private static long GetEntryTimestamp(object entry, string collectionTimestamp)
        {
            Dictionary<string, object> car = entry as Dictionary<string, object>;
            string modifiedAt = GetString(car, "modifiedAt");
            return ParseTimestamp(string.IsNullOrWhiteSpace(modifiedAt) ? collectionTimestamp : modifiedAt);
        }

        private static long ParseTimestamp(string value)
        {
            DateTimeOffset timestamp;
            return DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out timestamp)
                ? timestamp.UtcTicks
                : 0;
        }
    }

    internal sealed class DataDirectoryForm : Form
    {
        private readonly TextBox directory;

        public string SelectedDirectory { get; private set; }

        public DataDirectoryForm(string defaultDirectory)
        {
            Text = "选择 FH6 个人数据目录";
            Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            BackColor = Color.FromArgb(244, 248, 247);
            ForeColor = Color.FromArgb(18, 27, 25);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(560, 236);

            Label title = new Label();
            title.Text = "个人收藏与设置保存位置";
            title.Font = new Font(Font.FontFamily, 16F, FontStyle.Bold);
            title.Location = new Point(26, 22);
            title.AutoSize = true;

            Label hint = new Label();
            hint.Text = "首次启动请选择目录。默认与启动器同目录；旧数据会自动合并，原文件会保留。";
            hint.ForeColor = Color.FromArgb(88, 103, 99);
            hint.Location = new Point(28, 60);
            hint.AutoSize = true;

            directory = new TextBox();
            directory.Text = defaultDirectory;
            directory.Location = new Point(28, 100);
            directory.Size = new Size(410, 25);

            Button browseButton = new Button();
            browseButton.Text = "浏览...";
            browseButton.Location = new Point(448, 98);
            browseButton.Size = new Size(84, 29);
            browseButton.Click += BrowseForDirectory;

            Label fileHint = new Label();
            fileHint.Text = "将创建 " + UserDataStore.DataFileName;
            fileHint.ForeColor = Color.FromArgb(112, 122, 119);
            fileHint.Location = new Point(29, 133);
            fileHint.AutoSize = true;

            Button cancelButton = new Button();
            cancelButton.Text = "取消";
            cancelButton.DialogResult = DialogResult.Cancel;
            cancelButton.Location = new Point(356, 180);
            cancelButton.Size = new Size(82, 34);

            Button confirmButton = new Button();
            confirmButton.Text = "使用此目录";
            confirmButton.Location = new Point(448, 180);
            confirmButton.Size = new Size(84, 34);
            confirmButton.Click += ConfirmDirectory;

            Controls.AddRange(new Control[] { title, hint, directory, browseButton, fileHint, cancelButton, confirmButton });
            AcceptButton = confirmButton;
            CancelButton = cancelButton;
        }

        private void BrowseForDirectory(object sender, EventArgs eventArgs)
        {
            using (FolderBrowserDialog dialog = new FolderBrowserDialog())
            {
                dialog.Description = "选择 FH6 收藏和设置的数据目录";
                dialog.SelectedPath = directory.Text;
                dialog.ShowNewFolderButton = true;
                if (dialog.ShowDialog(this) == DialogResult.OK) directory.Text = dialog.SelectedPath;
            }
        }

        private void ConfirmDirectory(object sender, EventArgs eventArgs)
        {
            try
            {
                string selected = Path.GetFullPath(directory.Text.Trim());
                Directory.CreateDirectory(selected);
                SelectedDirectory = selected;
                DialogResult = DialogResult.OK;
                Close();
            }
            catch (Exception error)
            {
                MessageBox.Show("无法使用这个目录。\n\n" + error.Message, "目录不可用", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }
    }

    internal sealed class ConfigForm : Form
    {
        private readonly LauncherSettings originalSettings;
        private readonly RadioButton localOnly;
        private readonly RadioButton allowLan;
        private readonly NumericUpDown port;
        private readonly CheckBox openBrowser;

        public LauncherSettings SelectedSettings { get; private set; }

        public ConfigForm(LauncherSettings settings)
        {
            originalSettings = settings.Clone();
            Text = "FH6 收藏启动器";
            Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            BackColor = Color.FromArgb(244, 248, 247);
            ForeColor = Color.FromArgb(18, 27, 25);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(464, 382);

            Label title = new Label();
            title.Text = "启动 FH6 汽车收藏";
            title.Font = new Font(Font.FontFamily, 17F, FontStyle.Bold);
            title.Location = new Point(28, 24);
            title.AutoSize = true;

            Label subtitle = new Label();
            subtitle.Text = "选择访问范围后，将在本机启动网页服务。";
            subtitle.ForeColor = Color.FromArgb(88, 103, 99);
            subtitle.Location = new Point(30, 63);
            subtitle.AutoSize = true;

            Panel accessPanel = CreatePanel(new Point(28, 94), new Size(408, 124));
            Label accessLabel = CreateSectionLabel("访问范围", new Point(16, 13));
            localOnly = new RadioButton();
            localOnly.Text = "仅本机访问（推荐）";
            localOnly.Location = new Point(17, 46);
            localOnly.AutoSize = true;
            localOnly.Checked = !settings.AllowLan;

            allowLan = new RadioButton();
            allowLan.Text = "允许局域网设备访问";
            allowLan.Location = new Point(17, 79);
            allowLan.AutoSize = true;
            allowLan.Checked = settings.AllowLan;

            Label lanHint = new Label();
            lanHint.Text = "局域网模式可能触发 Windows 防火墙提示";
            lanHint.ForeColor = Color.FromArgb(112, 122, 119);
            lanHint.Font = new Font(Font.FontFamily, 8F);
            lanHint.Location = new Point(211, 82);
            lanHint.AutoSize = true;
            accessPanel.Controls.AddRange(new Control[] { accessLabel, localOnly, allowLan, lanHint });

            Panel optionsPanel = CreatePanel(new Point(28, 230), new Size(408, 88));
            Label portLabel = CreateSectionLabel("端口", new Point(16, 14));
            port = new NumericUpDown();
            port.Minimum = 1024;
            port.Maximum = 65535;
            port.Value = settings.Port;
            port.Location = new Point(70, 12);
            port.Size = new Size(90, 25);
            openBrowser = new CheckBox();
            openBrowser.Text = "启动后自动打开浏览器";
            openBrowser.Location = new Point(17, 52);
            openBrowser.AutoSize = true;
            openBrowser.Checked = settings.OpenBrowser;
            optionsPanel.Controls.AddRange(new Control[] { portLabel, port, openBrowser });

            Button cancelButton = new Button();
            cancelButton.Text = "取消";
            cancelButton.DialogResult = DialogResult.Cancel;
            cancelButton.FlatStyle = FlatStyle.Flat;
            cancelButton.FlatAppearance.BorderColor = Color.FromArgb(181, 195, 191);
            cancelButton.Location = new Point(258, 334);
            cancelButton.Size = new Size(82, 34);

            Button startButton = new Button();
            startButton.Text = "启动网站";
            startButton.BackColor = Color.FromArgb(204, 255, 0);
            startButton.ForeColor = Color.FromArgb(8, 13, 11);
            startButton.FlatStyle = FlatStyle.Flat;
            startButton.FlatAppearance.BorderSize = 0;
            startButton.Font = new Font(Font.FontFamily, 9F, FontStyle.Bold);
            startButton.Location = new Point(350, 334);
            startButton.Size = new Size(86, 34);
            startButton.Click += OnStart;

            Controls.AddRange(new Control[] { title, subtitle, accessPanel, optionsPanel, cancelButton, startButton });
            AcceptButton = startButton;
            CancelButton = cancelButton;
        }

        private static Panel CreatePanel(Point location, Size size)
        {
            Panel panel = new Panel();
            panel.Location = location;
            panel.Size = size;
            panel.BackColor = Color.White;
            panel.BorderStyle = BorderStyle.FixedSingle;
            return panel;
        }

        private Label CreateSectionLabel(string text, Point location)
        {
            Label label = new Label();
            label.Text = text;
            label.Font = new Font(Font.FontFamily, 9F, FontStyle.Bold);
            label.Location = location;
            label.AutoSize = true;
            return label;
        }

        private void OnStart(object sender, EventArgs eventArgs)
        {
            SelectedSettings = originalSettings.Clone();
            SelectedSettings.AllowLan = allowLan.Checked;
            IPAddress originalAddress;
            SelectedSettings.ListenAddress = allowLan.Checked
                ? "0.0.0.0"
                : (IPAddress.TryParse(originalSettings.ListenAddress, out originalAddress) && IPAddress.IsLoopback(originalAddress)
                    ? originalSettings.ListenAddress
                    : "127.0.0.1");
            SelectedSettings.Port = Decimal.ToInt32(port.Value);
            SelectedSettings.OpenBrowser = openBrowser.Checked;
            DialogResult = DialogResult.OK;
            Close();
        }
    }

    internal sealed class StaticSiteServer : IDisposable
    {
        private const int MaxCollectionBytes = 2000000;
        private readonly string root;
        private readonly IPAddress address;
        private readonly int port;
        private readonly UserDataStore dataStore;
        private TcpListener listener;
        private Thread listenerThread;
        private volatile bool running;

        public StaticSiteServer(string rootDirectory, LauncherSettings settings, UserDataStore store)
            : this(rootDirectory, settings.ListenAddress, settings.Port, store)
        {
        }

        public StaticSiteServer(string rootDirectory, string listenAddress, int serverPort, UserDataStore store)
        {
            root = Path.GetFullPath(rootDirectory).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            address = IPAddress.Parse(listenAddress);
            port = serverPort;
            if (store == null) throw new ArgumentNullException("store");
            dataStore = store;
        }

        public void Start()
        {
            listener = new TcpListener(address, port);
            listener.Start();
            running = true;
            listenerThread = new Thread(ListenLoop);
            listenerThread.IsBackground = true;
            listenerThread.Name = "FH6 local web server";
            listenerThread.Start();
        }

        public int BoundPort
        {
            get { return listener == null ? port : ((IPEndPoint)listener.LocalEndpoint).Port; }
        }

        private void ListenLoop()
        {
            while (running)
            {
                try
                {
                    TcpClient client = listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(HandleClient, client);
                }
                catch (SocketException)
                {
                    if (running) Thread.Sleep(50);
                }
                catch (ObjectDisposedException)
                {
                    break;
                }
            }
        }

        private void HandleClient(object state)
        {
            using (TcpClient client = (TcpClient)state)
            {
                client.ReceiveTimeout = 5000;
                client.SendTimeout = 5000;
                NetworkStream stream = client.GetStream();
                try
                {
                    RequestData request = ReadRequest(stream);
                    if (request == null)
                    {
                        WriteTextResponse(stream, 400, "Bad Request", "请求格式无效。", false);
                        return;
                    }

                    string requestPath = request.Url.Split('?')[0];
                    if (string.Equals(requestPath, "/api/collection", StringComparison.OrdinalIgnoreCase))
                    {
                        HandleCollectionRequest(stream, request);
                        return;
                    }

                    if (request.Method != "GET" && request.Method != "HEAD")
                    {
                        WriteTextResponse(stream, 405, "Method Not Allowed", "只支持 GET 和 HEAD 请求。", false);
                        return;
                    }

                    bool headOnly = request.Method == "HEAD";
                    string filePath = ResolvePath(request.Url);
                    if (filePath == null || !File.Exists(filePath))
                    {
                        WriteTextResponse(stream, 404, "Not Found", "页面不存在。", headOnly);
                        return;
                    }

                    byte[] data = File.ReadAllBytes(filePath);
                    WriteHeaders(stream, 200, "OK", GetMimeType(filePath), data.Length);
                    if (!headOnly) stream.Write(data, 0, data.Length);
                }
                catch (InvalidDataException error)
                {
                    WriteTextResponse(stream, 413, "Payload Too Large", error.Message, false);
                }
                catch
                {
                    // A browser closing a connection early should not stop the local server.
                }
            }
        }

        private RequestData ReadRequest(Stream stream)
        {
            const int maxHeaderBytes = 65536;
            byte[] buffer = new byte[8192];
            using (MemoryStream data = new MemoryStream())
            {
                int headerEnd = -1;
                int contentLength = 0;
                int expectedLength = -1;
                while (data.Length <= maxHeaderBytes + MaxCollectionBytes)
                {
                    int read = stream.Read(buffer, 0, buffer.Length);
                    if (read <= 0) break;
                    data.Write(buffer, 0, read);
                    byte[] current = data.GetBuffer();

                    if (headerEnd < 0)
                    {
                        headerEnd = FindHeaderEnd(current, (int)data.Length);
                        if (headerEnd >= 0)
                        {
                            if (headerEnd > maxHeaderBytes) return null;
                            string headerText = Encoding.ASCII.GetString(current, 0, headerEnd);
                            contentLength = ReadContentLength(headerText);
                            if (contentLength > MaxCollectionBytes) throw new InvalidDataException("收藏数据超过 2 MB 限制。");
                            expectedLength = headerEnd + 4 + contentLength;
                        }
                    }

                    if (expectedLength >= 0 && data.Length >= expectedLength) break;
                }

                if (headerEnd < 0 || expectedLength < 0 || data.Length < expectedLength) return null;
                byte[] requestBytes = data.ToArray();
                string headers = Encoding.ASCII.GetString(requestBytes, 0, headerEnd);
                string[] lines = headers.Split(new[] { "\r\n" }, StringSplitOptions.None);
                if (lines.Length == 0) return null;
                string[] requestParts = lines[0].Split(' ');
                if (requestParts.Length < 2) return null;

                return new RequestData
                {
                    Method = requestParts[0].ToUpperInvariant(),
                    Url = requestParts[1],
                    Body = contentLength == 0
                        ? ""
                        : Encoding.UTF8.GetString(requestBytes, headerEnd + 4, contentLength)
                };
            }
        }

        private static int FindHeaderEnd(byte[] data, int length)
        {
            for (int index = 0; index <= length - 4; index++)
            {
                if (data[index] == 13 && data[index + 1] == 10 && data[index + 2] == 13 && data[index + 3] == 10)
                {
                    return index;
                }
            }
            return -1;
        }

        private static int ReadContentLength(string headers)
        {
            foreach (string line in headers.Split(new[] { "\r\n" }, StringSplitOptions.None))
            {
                if (!line.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase)) continue;
                int value;
                return int.TryParse(line.Substring(line.IndexOf(':') + 1).Trim(), out value) && value >= 0 ? value : 0;
            }
            return 0;
        }

        private void HandleCollectionRequest(Stream stream, RequestData request)
        {
            if (request.Method == "GET" || request.Method == "HEAD")
            {
                string json = ReadSharedCollection();
                WriteJsonResponse(stream, 200, "OK", json, request.Method == "HEAD");
                return;
            }

            if (request.Method == "PUT")
            {
                try
                {
                    string json = MergeAndSaveCollection(request.Body);
                    WriteJsonResponse(stream, 200, "OK", json, false);
                }
                catch (ArgumentException error)
                {
                    WriteTextResponse(stream, 400, "Bad Request", error.Message, false);
                }
                catch (IOException)
                {
                    WriteTextResponse(stream, 500, "Internal Server Error", "无法保存收藏数据，请检查个人数据目录。", false);
                }
                catch (UnauthorizedAccessException)
                {
                    WriteTextResponse(stream, 500, "Internal Server Error", "个人数据目录没有写入权限。", false);
                }
                catch (Exception)
                {
                    WriteTextResponse(stream, 500, "Internal Server Error", "无法保存收藏数据。", false);
                }
                return;
            }

            WriteTextResponse(stream, 405, "Method Not Allowed", "收藏接口只支持 GET、HEAD 和 PUT。", false);
        }

        private string ReadSharedCollection()
        {
            return dataStore.GetCollectionJson();
        }

        private string MergeAndSaveCollection(string incomingJson)
        {
            return dataStore.MergeCollectionJson(incomingJson);
        }

        private static void WriteJsonResponse(Stream stream, int code, string reason, string json, bool headOnly)
        {
            byte[] body = Encoding.UTF8.GetBytes(json);
            WriteHeaders(stream, code, reason, "application/json; charset=utf-8", body.Length);
            if (!headOnly) stream.Write(body, 0, body.Length);
        }

        private sealed class RequestData
        {
            public string Method;
            public string Url;
            public string Body;
        }

        private string ResolvePath(string rawUrl)
        {
            string path = rawUrl.Split('?')[0].Split('#')[0];
            try { path = Uri.UnescapeDataString(path); }
            catch { return null; }
            path = path.TrimStart('/').Replace('/', Path.DirectorySeparatorChar);
            if (string.IsNullOrWhiteSpace(path)) path = "index.html";
            string fullPath = Path.GetFullPath(Path.Combine(root, path));
            return fullPath.StartsWith(root, StringComparison.OrdinalIgnoreCase) ? fullPath : null;
        }

        private static void WriteTextResponse(Stream stream, int code, string reason, string message, bool headOnly)
        {
            byte[] body = Encoding.UTF8.GetBytes(message);
            WriteHeaders(stream, code, reason, "text/plain; charset=utf-8", body.Length);
            if (!headOnly) stream.Write(body, 0, body.Length);
        }

        private static void WriteHeaders(Stream stream, int code, string reason, string contentType, int contentLength)
        {
            string headers = string.Format(
                "HTTP/1.1 {0} {1}\r\nContent-Type: {2}\r\nContent-Length: {3}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
                code, reason, contentType, contentLength);
            byte[] data = Encoding.ASCII.GetBytes(headers);
            stream.Write(data, 0, data.Length);
        }

        private static string GetMimeType(string path)
        {
            switch (Path.GetExtension(path).ToLowerInvariant())
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js": return "application/javascript; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".csv": return "text/csv; charset=utf-8";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".webp": return "image/webp";
                case ".svg": return "image/svg+xml";
                case ".mp3": return "audio/mpeg";
                case ".ico": return "image/x-icon";
                case ".woff": return "font/woff";
                case ".woff2": return "font/woff2";
                default: return "application/octet-stream";
            }
        }

        public void Dispose()
        {
            running = false;
            if (listener != null) listener.Stop();
            if (listenerThread != null && listenerThread.IsAlive && Thread.CurrentThread != listenerThread)
            {
                listenerThread.Join(1500);
            }
            listener = null;
            listenerThread = null;
        }
    }

    internal sealed class TrayContext : ApplicationContext
    {
        private StaticSiteServer server;
        private readonly NotifyIcon trayIcon;
        private readonly ServerStatusForm statusForm;
        private readonly ContextMenuStrip menu;
        private readonly UserDataStore dataStore;
        private readonly string siteRoot;
        private LauncherSettings settings;
        private string localUrl;
        private string lanUrl;
        private bool exiting;

        public TrayContext(StaticSiteServer siteServer, LauncherSettings initialSettings, UserDataStore store, string rootDirectory)
        {
            server = siteServer;
            settings = initialSettings.Clone();
            dataStore = store;
            siteRoot = rootDirectory;
            menu = new ContextMenuStrip();

            trayIcon = new NotifyIcon();
            trayIcon.Icon = SystemIcons.Application;
            trayIcon.Text = "FH6 汽车收藏";
            trayIcon.ContextMenuStrip = menu;
            trayIcon.Visible = true;
            trayIcon.DoubleClick += delegate { ShowStatus(); };

            UpdateUrls();
            statusForm = new ServerStatusForm(
                settings,
                localUrl,
                lanUrl,
                dataStore.DataDirectory,
                ApplyServerSettings,
                OpenBrowser,
                ShowUpdateDialog,
                ExitLauncher);
            RebuildTrayMenu();
            statusForm.Show();
            statusForm.Activate();

            if (settings.OpenBrowser) OpenBrowser(localUrl);
            trayIcon.BalloonTipTitle = "FH6 汽车收藏已启动";
            trayIcon.BalloonTipText = settings.AllowLan ? "本机：" + localUrl + "\n局域网：" + lanUrl : localUrl;
            trayIcon.ShowBalloonTip(3500);
        }

        private string ApplyServerSettings(LauncherSettings requested)
        {
            string validationMessage;
            if (!LauncherSettings.TryValidate(requested, out validationMessage)) return validationMessage;

            LauncherSettings previousSettings = settings.Clone();
            StaticSiteServer replacement = new StaticSiteServer(siteRoot, requested, dataStore);
            server.Dispose();
            try
            {
                replacement.Start();
            }
            catch (Exception startError)
            {
                replacement.Dispose();
                string restoreError = RestoreServer(previousSettings);
                return restoreError == null
                    ? "无法应用新的监听设置，已恢复原服务。\n\n" + startError.Message
                    : "新设置启动失败，原服务也无法恢复。请退出后重新启动。\n\n" + startError.Message + "\n\n恢复失败：" + restoreError;
            }

            try
            {
                dataStore.SaveSettings(requested);
            }
            catch (Exception saveError)
            {
                replacement.Dispose();
                string restoreError = RestoreServer(previousSettings);
                return restoreError == null
                    ? "无法保存设置，已恢复原服务。\n\n" + saveError.Message
                    : "设置无法保存，原服务也无法恢复。请退出后重新启动。\n\n" + saveError.Message + "\n\n恢复失败：" + restoreError;
            }

            server = replacement;
            settings = requested.Clone();
            UpdateUrls();
            RebuildTrayMenu();
            statusForm.UpdateServerState(settings, localUrl, lanUrl);
            return null;
        }

        private string RestoreServer(LauncherSettings previousSettings)
        {
            try
            {
                server = new StaticSiteServer(siteRoot, previousSettings, dataStore);
                server.Start();
                return null;
            }
            catch (Exception error)
            {
                return error.Message;
            }
        }

        private void UpdateUrls()
        {
            string localHost = settings.AllowLan || string.Equals(settings.ListenAddress, "0.0.0.0", StringComparison.Ordinal)
                ? "127.0.0.1"
                : settings.ListenAddress;
            localUrl = BuildUrl(localHost, settings.Port);
            string lanAddress = settings.AllowLan ? FindLanAddress() : null;
            lanUrl = string.IsNullOrWhiteSpace(lanAddress) ? null : BuildUrl(lanAddress, settings.Port);
        }

        private static string BuildUrl(string host, int port)
        {
            return string.Format(CultureInfo.InvariantCulture, "http://{0}:{1}/", host, port);
        }

        private void RebuildTrayMenu()
        {
            menu.Items.Clear();
            menu.Items.Add("显示服务信息", null, delegate { ShowStatus(); });
            menu.Items.Add("打开网站", null, delegate { OpenBrowser(localUrl); });
            ToolStripItem copyLan = menu.Items.Add("复制局域网地址", null, delegate { CopyText(lanUrl); });
            copyLan.Enabled = !string.IsNullOrWhiteSpace(lanUrl);
            menu.Items.Add("获取更新", null, delegate { ShowUpdateDialog(); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("退出", null, delegate { ExitLauncher(); });
        }

        private static void CopyText(string value)
        {
            if (string.IsNullOrWhiteSpace(value)) return;
            try { Clipboard.SetText(value); }
            catch { }
        }

        private static void OpenBrowser(string url)
        {
            try { Process.Start(url); }
            catch (Exception error)
            {
                MessageBox.Show("无法自动打开浏览器。\n\n" + url + "\n\n" + error.Message, "FH6 收藏启动器", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private static string FindLanAddress()
        {
            try
            {
                foreach (NetworkInterface adapter in NetworkInterface.GetAllNetworkInterfaces()
                    .Where(item => item.OperationalStatus == OperationalStatus.Up)
                    .OrderByDescending(GetAdapterPriority))
                {
                    if (IsVirtualAdapter(adapter)) continue;
                    IPInterfaceProperties properties = adapter.GetIPProperties();
                    bool hasGateway = properties.GatewayAddresses.Any(item =>
                        item.Address.AddressFamily == AddressFamily.InterNetwork && !item.Address.Equals(IPAddress.Any));
                    if (!hasGateway) continue;
                    IPAddress address = properties.UnicastAddresses
                        .Select(item => item.Address)
                        .FirstOrDefault(item => item.AddressFamily == AddressFamily.InterNetwork && IsPrivateLanAddress(item));
                    if (address != null) return address.ToString();
                }

                IPAddress fallback = NetworkInterface.GetAllNetworkInterfaces()
                    .Where(item => item.OperationalStatus == OperationalStatus.Up && !IsVirtualAdapter(item))
                    .SelectMany(item => item.GetIPProperties().UnicastAddresses)
                    .Select(item => item.Address)
                    .FirstOrDefault(item => item.AddressFamily == AddressFamily.InterNetwork && IsPrivateLanAddress(item));
                return fallback == null ? null : fallback.ToString();
            }
            catch
            {
                return null;
            }
        }

        private static int GetAdapterPriority(NetworkInterface adapter)
        {
            if (adapter.NetworkInterfaceType == NetworkInterfaceType.Wireless80211) return 3;
            if (adapter.NetworkInterfaceType == NetworkInterfaceType.Ethernet ||
                adapter.NetworkInterfaceType == NetworkInterfaceType.GigabitEthernet) return 2;
            return 1;
        }

        private static bool IsVirtualAdapter(NetworkInterface adapter)
        {
            string name = (adapter.Name + " " + adapter.Description).ToLowerInvariant();
            string[] virtualNames = { "virtual", "vmware", "hyper-v", "wsl", "loopback", "tunnel", "bluetooth", "meta", "vethernet" };
            return virtualNames.Any(name.Contains);
        }

        private static bool IsPrivateLanAddress(IPAddress address)
        {
            byte[] bytes = address.GetAddressBytes();
            return bytes.Length == 4 && (
                bytes[0] == 10 ||
                (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31) ||
                (bytes[0] == 192 && bytes[1] == 168));
        }

        private void ShowStatus()
        {
            if (!statusForm.Visible) statusForm.Show();
            if (statusForm.WindowState == FormWindowState.Minimized) statusForm.WindowState = FormWindowState.Normal;
            statusForm.Activate();
            statusForm.BringToFront();
        }

        private void ShowUpdateDialog()
        {
            using (UpdateForm form = new UpdateForm(settings, OpenBrowser, InstallDownloadedUpdate))
            {
                form.ShowDialog(statusForm);
            }
        }

        private void InstallDownloadedUpdate(string downloadedPath)
        {
            try
            {
                UpdateManager.StartReplacement(downloadedPath);
            }
            catch (Exception error)
            {
                MessageBox.Show("无法启动自动替换程序。\n\n" + error.Message, "自动更新失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            ExitLauncher();
        }

        private void OpenExecutableDirectoryAndExit()
        {
            try
            {
                string directory = LauncherEnvironment.DistributionDirectory;
                if (LauncherEnvironment.IsSingleFileHost)
                {
                    Process.Start("explorer.exe", "\"" + directory + "\"");
                }
                else
                {
                    Process.Start("explorer.exe", "/select,\"" + Application.ExecutablePath + "\"");
                }
            }
            catch (Exception error)
            {
                MessageBox.Show("无法打开程序目录。\n\n" + error.Message, "FH6 收藏启动器", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            ExitLauncher();
        }

        private void ExitLauncher()
        {
            if (exiting) return;
            exiting = true;
            statusForm.CloseForExit();
            trayIcon.Visible = false;
            trayIcon.Dispose();
            server.Dispose();
            ExitThread();
        }
    }

    internal sealed class ServerStatusForm : Form
    {
        private readonly Func<LauncherSettings, string> applySettings;
        private readonly Action<string> openBrowser;
        private readonly TextBox localAddress;
        private readonly TextBox lanAddress;
        private readonly Button localCopyButton;
        private readonly Button lanCopyButton;
        private readonly TextBox listenAddress;
        private readonly NumericUpDown port;
        private readonly CheckBox allowLan;
        private readonly Button applyButton;
        private LauncherSettings currentSettings;
        private bool updatingControls;
        private bool allowClose;

        public ServerStatusForm(
            LauncherSettings settings,
            string localUrl,
            string lanUrl,
            string dataDirectory,
            Func<LauncherSettings, string> applyServerSettings,
            Action<string> browserAction,
            Action showUpdate,
            Action exitLauncher)
        {
            applySettings = applyServerSettings;
            openBrowser = browserAction;
            Text = "FH6 收藏服务";
            Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            BackColor = Color.FromArgb(244, 248, 247);
            ForeColor = Color.FromArgb(18, 27, 25);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(600, 515);

            Label status = new Label();
            status.Text = "●  网站服务正在运行";
            status.ForeColor = Color.FromArgb(27, 143, 75);
            status.Font = new Font(Font.FontFamily, 15F, FontStyle.Bold);
            status.Location = new Point(28, 24);
            status.AutoSize = true;

            Label hint = new Label();
            hint.Text = "可在运行期间调整监听地址、端口和局域网访问范围。";
            hint.ForeColor = Color.FromArgb(88, 103, 99);
            hint.Location = new Point(30, 61);
            hint.AutoSize = true;

            Panel addressPanel = new Panel();
            addressPanel.Location = new Point(28, 88);
            addressPanel.Size = new Size(544, 150);
            addressPanel.BackColor = Color.White;
            addressPanel.BorderStyle = BorderStyle.FixedSingle;

            AddAddressRow(addressPanel, "本机地址", 17, out localAddress, out localCopyButton);
            AddAddressRow(
                addressPanel,
                "局域网地址",
                82,
                out lanAddress,
                out lanCopyButton);

            Panel settingsPanel = new Panel();
            settingsPanel.Location = new Point(28, 250);
            settingsPanel.Size = new Size(544, 126);
            settingsPanel.BackColor = Color.White;
            settingsPanel.BorderStyle = BorderStyle.FixedSingle;

            Label listenLabel = CreateLabel("监听地址", new Point(16, 14), true);
            listenAddress = new TextBox();
            listenAddress.Location = new Point(16, 40);
            listenAddress.Size = new Size(150, 25);

            Label portLabel = CreateLabel("端口", new Point(184, 14), true);
            port = new NumericUpDown();
            port.Minimum = 1024;
            port.Maximum = 65535;
            port.Location = new Point(184, 40);
            port.Size = new Size(90, 25);

            allowLan = new CheckBox();
            allowLan.Text = "允许局域网访问";
            allowLan.Location = new Point(294, 41);
            allowLan.AutoSize = true;
            allowLan.CheckedChanged += OnLanSettingChanged;

            applyButton = CreateButton("应用并重启", new Point(434, 36), new Size(92, 32), true);
            applyButton.Click += ApplyChanges;

            Label restartHint = CreateLabel("更改会短暂重启本地服务；若新端口不可用，将自动恢复原设置。", new Point(16, 84), false);
            restartHint.ForeColor = Color.FromArgb(112, 122, 119);
            settingsPanel.Controls.AddRange(new Control[] { listenLabel, listenAddress, portLabel, port, allowLan, applyButton, restartHint });

            Label dataHint = new Label();
            dataHint.Text = "个人数据：" + (dataDirectory ?? "仅内存自测");
            dataHint.ForeColor = Color.FromArgb(88, 103, 99);
            dataHint.Location = new Point(30, 391);
            dataHint.Size = new Size(542, 40);
            dataHint.AutoEllipsis = true;

            Button openButton = CreateButton("打开网站", new Point(72, 451), new Size(102, 38), false);
            openButton.Click += delegate { OpenCurrentAddress(localAddress); };

            Button updateButton = CreateButton("获取更新", new Point(190, 451), new Size(102, 38), false);
            updateButton.Click += delegate { showUpdate(); };

            Button hideButton = CreateButton("隐藏到托盘", new Point(308, 451), new Size(102, 38), false);
            hideButton.Click += delegate { Hide(); };

            Button exitButton = CreateButton("退出服务", new Point(426, 451), new Size(102, 38), true);
            exitButton.Click += delegate { exitLauncher(); };

            Controls.AddRange(new Control[] { status, hint, addressPanel, settingsPanel, dataHint, openButton, updateButton, hideButton, exitButton });
            UpdateServerState(settings, localUrl, lanUrl);
            FormClosing += delegate(object sender, FormClosingEventArgs eventArgs)
            {
                if (allowClose) return;
                eventArgs.Cancel = true;
                Hide();
            };
        }

        private void AddAddressRow(Panel panel, string labelText, int top, out TextBox value, out Button action)
        {
            Label label = CreateLabel(labelText, new Point(16, top), true);

            value = new TextBox();
            value.ReadOnly = true;
            value.BorderStyle = BorderStyle.FixedSingle;
            value.Location = new Point(16, top + 24);
            value.Size = new Size(406, 25);

            action = CreateButton("复制", new Point(434, top + 22), new Size(92, 29), false);
            TextBox addressValue = value;
            action.Click += delegate
            {
                try { if (addressValue.Enabled) Clipboard.SetText(addressValue.Text); }
                catch { }
            };
            value.DoubleClick += delegate { OpenCurrentAddress(addressValue); };
            panel.Controls.AddRange(new Control[] { label, value, action });
        }

        private Label CreateLabel(string text, Point location, bool bold)
        {
            Label label = new Label();
            label.Text = text;
            label.Font = new Font(Font.FontFamily, 9F, bold ? FontStyle.Bold : FontStyle.Regular);
            label.Location = location;
            label.AutoSize = true;
            return label;
        }

        private void OpenCurrentAddress(TextBox value)
        {
            if (value.Enabled && ReleaseSources.IsWebUrl(value.Text)) openBrowser(value.Text);
        }

        private void OnLanSettingChanged(object sender, EventArgs eventArgs)
        {
            if (updatingControls) return;
            listenAddress.Text = allowLan.Checked ? "0.0.0.0" : "127.0.0.1";
        }

        private void ApplyChanges(object sender, EventArgs eventArgs)
        {
            LauncherSettings requested = currentSettings.Clone();
            requested.ListenAddress = listenAddress.Text.Trim();
            requested.Port = Decimal.ToInt32(port.Value);
            requested.AllowLan = allowLan.Checked;

            applyButton.Enabled = false;
            UseWaitCursor = true;
            try
            {
                string error = applySettings(requested);
                if (error != null)
                {
                    MessageBox.Show(error, "无法应用设置", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
            finally
            {
                UseWaitCursor = false;
                applyButton.Enabled = true;
            }
        }

        public void UpdateServerState(LauncherSettings settings, string localUrl, string lanUrl)
        {
            currentSettings = settings.Clone();
            updatingControls = true;
            listenAddress.Text = settings.ListenAddress;
            port.Value = Math.Min(port.Maximum, Math.Max(port.Minimum, settings.Port));
            allowLan.Checked = settings.AllowLan;
            updatingControls = false;

            SetAddressState(localAddress, localCopyButton, localUrl, true);
            SetAddressState(
                lanAddress,
                lanCopyButton,
                lanUrl ?? (settings.AllowLan ? "未检测到可用的局域网 IPv4 地址" : "未启用局域网访问"),
                lanUrl != null);
        }

        private static void SetAddressState(TextBox value, Button action, string text, bool enabled)
        {
            value.Text = text;
            value.Enabled = enabled;
            value.BackColor = enabled ? Color.White : Color.FromArgb(241, 243, 242);
            value.ForeColor = enabled ? Color.FromArgb(16, 50, 46) : Color.FromArgb(125, 132, 129);
            action.Enabled = enabled;
            action.Text = enabled ? "复制" : "未启用";
        }

        internal static Button CreateButton(string text, Point location, Size size, bool dark)
        {
            Button button = new Button();
            button.Text = text;
            button.Location = location;
            button.Size = size;
            button.FlatStyle = FlatStyle.Flat;
            button.FlatAppearance.BorderColor = dark ? Color.FromArgb(5, 7, 6) : Color.FromArgb(181, 195, 191);
            button.BackColor = dark ? Color.FromArgb(5, 7, 6) : Color.White;
            button.ForeColor = dark ? Color.White : Color.FromArgb(18, 27, 25);
            return button;
        }

        public void CloseForExit()
        {
            allowClose = true;
            Close();
        }
    }

    internal sealed class UpdateForm : Form
    {
        private readonly LauncherSettings settings;
        private readonly Action<string> installUpdate;
        private readonly Label status;
        private readonly ProgressBar progress;
        private readonly Button automaticButton;
        private readonly Button closeButton;
        private bool updating;

        public UpdateForm(LauncherSettings launcherSettings, Action<string> openBrowser, Action<string> installDownloadedUpdate)
        {
            settings = launcherSettings.Clone();
            installUpdate = installDownloadedUpdate;
            Text = "更新 FH6 收藏启动器";
            Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            BackColor = Color.FromArgb(244, 248, 247);
            ForeColor = Color.FromArgb(18, 27, 25);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterParent;
            ClientSize = new Size(560, 394);

            Label title = new Label();
            title.Text = "自动更新完整 EXE";
            title.Font = new Font(Font.FontFamily, 16F, FontStyle.Bold);
            title.Location = new Point(27, 22);
            title.AutoSize = true;

            Label version = new Label();
            version.Text = "当前版本 v" + ReleaseSources.CurrentVersion;
            version.ForeColor = Color.FromArgb(88, 103, 99);
            version.Location = new Point(30, 56);
            version.AutoSize = true;

            Label instructions = new Label();
            instructions.Text =
                "启动器会检查 Release、下载并直接替换当前 EXE，\n" +
                "退出当前服务后自动替换并重新启动。个人数据不会被覆盖。";
            instructions.ForeColor = Color.FromArgb(88, 103, 99);
            instructions.Location = new Point(29, 84);
            instructions.Size = new Size(500, 48);

            status = new Label();
            status.Text = "准备检查更新。";
            status.Location = new Point(29, 143);
            status.Size = new Size(502, 22);

            progress = new ProgressBar();
            progress.Location = new Point(29, 170);
            progress.Size = new Size(502, 18);
            progress.Minimum = 0;
            progress.Maximum = 100;
            progress.Value = 0;

            Panel sourcePanel = new Panel();
            sourcePanel.Location = new Point(28, 208);
            sourcePanel.Size = new Size(504, 84);
            sourcePanel.BackColor = Color.White;
            sourcePanel.BorderStyle = BorderStyle.FixedSingle;

            bool hasGitCode = ReleaseSources.IsWebUrl(settings.GitCodeReleaseUrl);
            Button gitCodeButton = ServerStatusForm.CreateButton(
                hasGitCode ? "GitCode 国内下载" : "GitCode 地址待配置",
                new Point(16, 23),
                new Size(218, 36),
                hasGitCode);
            gitCodeButton.Enabled = hasGitCode;
            gitCodeButton.Click += delegate { openBrowser(settings.GitCodeReleaseUrl); };

            Button githubButton = ServerStatusForm.CreateButton("GitHub Release（备用）", new Point(250, 23), new Size(236, 36), false);
            githubButton.Enabled = ReleaseSources.IsWebUrl(settings.GitHubReleaseUrl);
            githubButton.Click += delegate { openBrowser(settings.GitHubReleaseUrl); };
            sourcePanel.Controls.AddRange(new Control[] { gitCodeButton, githubButton });

            closeButton = ServerStatusForm.CreateButton("稍后", new Point(322, 326), new Size(92, 38), false);
            closeButton.DialogResult = DialogResult.Cancel;

            automaticButton = ServerStatusForm.CreateButton("检查并自动更新", new Point(424, 326), new Size(108, 38), true);
            automaticButton.Click += RunAutomaticUpdate;

            Controls.AddRange(new Control[] { title, version, instructions, status, progress, sourcePanel, closeButton, automaticButton });
            CancelButton = closeButton;
            AcceptButton = automaticButton;
            FormClosing += delegate(object sender, FormClosingEventArgs eventArgs)
            {
                if (!updating) return;
                eventArgs.Cancel = true;
                MessageBox.Show("更新文件正在下载，请等待完成。", "正在更新", MessageBoxButtons.OK, MessageBoxIcon.Information);
            };
        }

        private async void RunAutomaticUpdate(object sender, EventArgs eventArgs)
        {
            if (updating) return;
            updating = true;
            automaticButton.Enabled = false;
            closeButton.Enabled = false;
            progress.Value = 0;
            status.Text = "正在检查 GitCode / GitHub Release...";
            try
            {
                UpdatePackage package = await UpdateManager.CheckLatestAsync(settings);
                if (package == null)
                {
                    status.Text = "当前已是最新版本 v" + ReleaseSources.CurrentVersion + "。";
                    return;
                }

                string sizeText = package.Size > 0
                    ? string.Format(CultureInfo.InvariantCulture, "{0:0.0} MB", package.Size / 1024d / 1024d)
                    : "未知大小";
                DialogResult answer = MessageBox.Show(
                    "发现新版本 " + package.TagName + "（" + sizeText + "）。\n\n" +
                    "将从 " + package.SourceName + " 下载完整 EXE，下载完成后自动替换并重启。是否继续？",
                    "发现可用更新",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Question);
                if (answer != DialogResult.Yes)
                {
                    status.Text = "已取消更新。";
                    return;
                }

                status.Text = "正在从 " + package.SourceName + " 下载 " + package.AssetName + "...";
                string downloadedPath = await UpdateManager.DownloadAsync(package, UpdateProgress, UpdateSource);
                status.Text = "下载完成，正在退出并替换 EXE...";
                updating = false;
                Close();
                installUpdate(downloadedPath);
            }
            catch (Exception error)
            {
                status.Text = "自动更新失败，可使用下方发行页手动下载。";
                MessageBox.Show("自动更新失败。\n\n" + error.Message, "更新失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                if (!IsDisposed)
                {
                    updating = false;
                    automaticButton.Enabled = true;
                    closeButton.Enabled = true;
                }
            }
        }

        private void UpdateProgress(int value)
        {
            if (IsDisposed) return;
            int normalized = Math.Max(progress.Minimum, Math.Min(progress.Maximum, value));
            progress.Value = normalized;
            status.Text = "正在下载更新... " + normalized.ToString(CultureInfo.InvariantCulture) + "%";
        }

        private void UpdateSource(string sourceName)
        {
            if (IsDisposed) return;
            status.Text = "正在从 " + sourceName + " 下载完整 EXE...";
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            if (args.Length > 0 && string.Equals(args[0], "--update-check-test", StringComparison.OrdinalIgnoreCase))
            {
                try
                {
                    UpdateManager.CheckLatestAsync(new LauncherSettings()).GetAwaiter().GetResult();
                    Environment.ExitCode = 0;
                }
                catch
                {
                    Environment.ExitCode = 1;
                }
                return;
            }
            if (args.Length > 0 && string.Equals(args[0], "--self-test", StringComparison.OrdinalIgnoreCase))
            {
                Environment.ExitCode = RunSelfTest() ? 0 : 1;
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            string siteRoot = FindSiteRoot();
            if (siteRoot == null)
            {
                MessageBox.Show("启动器旁边没有找到 index.html。\n请把启动器放在 FH6carlist 项目目录中。", "无法启动", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            UserDataStore dataStore;
            if (!TryOpenUserDataStore(out dataStore)) return;
            LauncherSettings savedSettings = dataStore.LoadSettings();
            using (ConfigForm form = new ConfigForm(savedSettings))
            {
                if (form.ShowDialog() != DialogResult.OK) return;
                LauncherSettings settings = form.SelectedSettings;
                StaticSiteServer server = new StaticSiteServer(siteRoot, settings, dataStore);
                try
                {
                    server.Start();
                }
                catch (Exception error)
                {
                    server.Dispose();
                    MessageBox.Show(
                        string.Format("无法监听端口 {0}。请换一个端口后重试。\n\n{1}", settings.Port, error.Message),
                        "启动失败",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    return;
                }

                try
                {
                    dataStore.SaveSettings(settings);
                }
                catch (Exception error)
                {
                    server.Dispose();
                    MessageBox.Show(
                        "网站服务可以启动，但无法保存启动设置。\n\n" + error.Message,
                        "无法保存设置",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error);
                    return;
                }

                Application.Run(new TrayContext(server, settings, dataStore, siteRoot));
            }
        }

        private static bool TryOpenUserDataStore(out UserDataStore store)
        {
            store = null;
            string dataDirectory;
            bool hasSavedLocation = DataDirectoryLocator.TryLoad(out dataDirectory);
            bool locationChanged = !hasSavedLocation;
            string defaultDirectory = LauncherEnvironment.DistributionDirectory;

            if (!hasSavedLocation)
            {
                using (DataDirectoryForm form = new DataDirectoryForm(defaultDirectory))
                {
                    if (form.ShowDialog() != DialogResult.OK) return false;
                    dataDirectory = form.SelectedDirectory;
                    locationChanged = true;
                }
            }

            try
            {
                store = UserDataStore.Open(dataDirectory, defaultDirectory);
            }
            catch (Exception firstError)
            {
                if (!hasSavedLocation)
                {
                    MessageBox.Show("无法初始化个人数据。\n\n" + firstError.Message, "个人数据不可用", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return false;
                }

                MessageBox.Show(
                    "上次使用的个人数据目录无法打开，请重新选择。\n\n" + firstError.Message,
                    "个人数据不可用",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
                using (DataDirectoryForm form = new DataDirectoryForm(defaultDirectory))
                {
                    if (form.ShowDialog() != DialogResult.OK) return false;
                    dataDirectory = form.SelectedDirectory;
                    locationChanged = true;
                }
                try
                {
                    store = UserDataStore.Open(dataDirectory, defaultDirectory);
                }
                catch (Exception secondError)
                {
                    MessageBox.Show("无法初始化个人数据。\n\n" + secondError.Message, "个人数据不可用", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return false;
                }
            }

            if (!locationChanged) return true;
            try
            {
                DataDirectoryLocator.Save(dataDirectory);
            }
            catch (Exception error)
            {
                MessageBox.Show(
                    "个人数据可以使用，但无法记住所选目录；下次启动时会再次询问。\n\n" + error.Message,
                    "无法保存目录位置",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);
            }
            return true;
        }

        private static string FindSiteRoot()
        {
            string current = Path.GetFullPath(AppDomain.CurrentDomain.BaseDirectory);
            for (int depth = 0; depth < 3 && current != null; depth++)
            {
                if (File.Exists(Path.Combine(current, "index.html"))) return current;
                DirectoryInfo parent = Directory.GetParent(current.TrimEnd(Path.DirectorySeparatorChar));
                current = parent == null ? null : parent.FullName;
            }
            return null;
        }

        private static bool RunSelfTest()
        {
            string siteRoot = FindSiteRoot();
            if (siteRoot == null) return false;
            UserDataStore dataStore = UserDataStore.CreateEphemeral();
            using (StaticSiteServer server = new StaticSiteServer(siteRoot, "127.0.0.1", 0, dataStore))
            {
                try
                {
                    server.Start();
                    HttpWebRequest pageRequest = (HttpWebRequest)WebRequest.Create(
                        string.Format("http://127.0.0.1:{0}/index.html", server.BoundPort));
                    pageRequest.Timeout = 5000;
                    using (HttpWebResponse response = (HttpWebResponse)pageRequest.GetResponse())
                    using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                    {
                        string html = reader.ReadToEnd();
                        if (response.StatusCode != HttpStatusCode.OK || html.IndexOf("<!doctype html", StringComparison.OrdinalIgnoreCase) < 0) return false;
                    }

                    string timestamp = DateTimeOffset.UtcNow.ToString("o", CultureInfo.InvariantCulture);
                    string payload = "{\"version\":1,\"updatedAt\":\"" + timestamp + "\",\"cars\":{\"self-test-car\":{\"owned\":true,\"setups\":[{\"id\":\"setup-self-test\",\"label\":\"同步测试\"}],\"modifiedAt\":\"" + timestamp + "\"}}}";
                    byte[] body = Encoding.UTF8.GetBytes(payload);
                    HttpWebRequest putRequest = (HttpWebRequest)WebRequest.Create(
                        string.Format("http://127.0.0.1:{0}/api/collection", server.BoundPort));
                    putRequest.Method = "PUT";
                    putRequest.ContentType = "application/json; charset=utf-8";
                    putRequest.ContentLength = body.Length;
                    putRequest.Timeout = 5000;
                    using (Stream requestStream = putRequest.GetRequestStream()) requestStream.Write(body, 0, body.Length);
                    using (HttpWebResponse putResponse = (HttpWebResponse)putRequest.GetResponse())
                    {
                        if (putResponse.StatusCode != HttpStatusCode.OK) return false;
                    }

                    string olderTimestamp = DateTimeOffset.UtcNow.AddMinutes(-5).ToString("o", CultureInfo.InvariantCulture);
                    string phoneTimestamp = DateTimeOffset.UtcNow.AddSeconds(1).ToString("o", CultureInfo.InvariantCulture);
                    string phonePayload = "{\"version\":1,\"updatedAt\":\"" + phoneTimestamp + "\",\"cars\":{\"self-test-car\":{\"owned\":false,\"modifiedAt\":\"" + olderTimestamp + "\"},\"phone-test-car\":{\"owned\":true,\"modifiedAt\":\"" + phoneTimestamp + "\"}}}";
                    byte[] phoneBody = Encoding.UTF8.GetBytes(phonePayload);
                    HttpWebRequest phoneRequest = (HttpWebRequest)WebRequest.Create(
                        string.Format("http://127.0.0.1:{0}/api/collection", server.BoundPort));
                    phoneRequest.Method = "PUT";
                    phoneRequest.ContentType = "application/json; charset=utf-8";
                    phoneRequest.ContentLength = phoneBody.Length;
                    phoneRequest.Timeout = 5000;
                    using (Stream requestStream = phoneRequest.GetRequestStream()) requestStream.Write(phoneBody, 0, phoneBody.Length);
                    using (HttpWebResponse phoneResponse = (HttpWebResponse)phoneRequest.GetResponse())
                    {
                        if (phoneResponse.StatusCode != HttpStatusCode.OK) return false;
                    }

                    HttpWebRequest getRequest = (HttpWebRequest)WebRequest.Create(
                        string.Format("http://127.0.0.1:{0}/api/collection", server.BoundPort));
                    getRequest.Timeout = 5000;
                    using (HttpWebResponse getResponse = (HttpWebResponse)getRequest.GetResponse())
                    using (StreamReader reader = new StreamReader(getResponse.GetResponseStream(), Encoding.UTF8))
                    {
                        string json = reader.ReadToEnd();
                        JavaScriptSerializer testSerializer = new JavaScriptSerializer();
                        Dictionary<string, object> result = testSerializer.DeserializeObject(json) as Dictionary<string, object>;
                        Dictionary<string, object> cars = result == null ? null : result["cars"] as Dictionary<string, object>;
                        Dictionary<string, object> savedCar = cars == null ? null : cars["self-test-car"] as Dictionary<string, object>;
                        return getResponse.StatusCode == HttpStatusCode.OK &&
                            json.Contains("同步测试") &&
                            cars != null && cars.ContainsKey("phone-test-car") &&
                            savedCar != null && savedCar.ContainsKey("owned") && Convert.ToBoolean(savedCar["owned"], CultureInfo.InvariantCulture);
                    }
                }
                catch
                {
                    return false;
                }
            }
        }
    }
}
