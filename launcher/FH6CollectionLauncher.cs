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
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using System.Web.Script.Serialization;

namespace FH6CollectionLauncher
{
    internal sealed class LauncherSettings
    {
        public bool AllowLan;
        public int Port = 5175;
        public bool OpenBrowser = true;

        public static string SettingsPath
        {
            get { return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "launcher-settings.json"); }
        }

        public static LauncherSettings Load()
        {
            LauncherSettings settings = new LauncherSettings();
            try
            {
                if (!File.Exists(SettingsPath)) return settings;
                string json = File.ReadAllText(SettingsPath, Encoding.UTF8);
                settings.AllowLan = ReadBoolean(json, "allowLan", false);
                settings.OpenBrowser = ReadBoolean(json, "openBrowser", true);
                Match portMatch = Regex.Match(json, "\"port\"\\s*:\\s*(\\d+)", RegexOptions.IgnoreCase);
                int port;
                if (portMatch.Success && int.TryParse(portMatch.Groups[1].Value, out port) && port >= 1024 && port <= 65535)
                {
                    settings.Port = port;
                }
            }
            catch
            {
                // A damaged optional settings file should never prevent the launcher from opening.
            }
            return settings;
        }

        public void Save()
        {
            try
            {
                string json = string.Format(
                    "{{\r\n  \"allowLan\": {0},\r\n  \"port\": {1},\r\n  \"openBrowser\": {2}\r\n}}\r\n",
                    AllowLan.ToString().ToLowerInvariant(),
                    Port,
                    OpenBrowser.ToString().ToLowerInvariant());
                File.WriteAllText(SettingsPath, json, new UTF8Encoding(false));
            }
            catch
            {
                // Saving preferences is convenient but not required to run the site.
            }
        }

        private static bool ReadBoolean(string json, string key, bool fallback)
        {
            Match match = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(true|false)", RegexOptions.IgnoreCase);
            return match.Success ? string.Equals(match.Groups[1].Value, "true", StringComparison.OrdinalIgnoreCase) : fallback;
        }
    }

    internal sealed class ConfigForm : Form
    {
        private readonly RadioButton localOnly;
        private readonly RadioButton allowLan;
        private readonly NumericUpDown port;
        private readonly CheckBox openBrowser;

        public LauncherSettings SelectedSettings { get; private set; }

        public ConfigForm(LauncherSettings settings)
        {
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
            SelectedSettings = new LauncherSettings();
            SelectedSettings.AllowLan = allowLan.Checked;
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
        private readonly string collectionPath;
        private readonly IPAddress address;
        private readonly int port;
        private readonly object collectionGate = new object();
        private readonly JavaScriptSerializer serializer = new JavaScriptSerializer();
        private Dictionary<string, object> memoryCollection;
        private TcpListener listener;
        private Thread listenerThread;
        private volatile bool running;

        public StaticSiteServer(string rootDirectory, bool allowLan, int serverPort, bool ephemeralCollection = false)
        {
            root = Path.GetFullPath(rootDirectory).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            string configuredCollectionPath = Environment.GetEnvironmentVariable("FH6_COLLECTION_PATH");
            collectionPath = ephemeralCollection
                ? null
                : (string.IsNullOrWhiteSpace(configuredCollectionPath)
                    ? Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "portable-collection.json")
                    : Path.GetFullPath(configuredCollectionPath));
            address = allowLan ? IPAddress.Any : IPAddress.Loopback;
            port = serverPort;
            serializer.MaxJsonLength = MaxCollectionBytes;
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
                return;
            }

            WriteTextResponse(stream, 405, "Method Not Allowed", "收藏接口只支持 GET、HEAD 和 PUT。", false);
        }

        private string ReadSharedCollection()
        {
            lock (collectionGate)
            {
                Dictionary<string, object> collection = ReadCollectionFile();
                return serializer.Serialize(collection);
            }
        }

        private string MergeAndSaveCollection(string incomingJson)
        {
            lock (collectionGate)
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

                Dictionary<string, object> merged = MergeCollections(ReadCollectionFile(), incoming);
                string json = serializer.Serialize(merged);
                if (collectionPath == null) memoryCollection = merged;
                else File.WriteAllText(collectionPath, json + Environment.NewLine, new UTF8Encoding(false));
                return json;
            }
        }

        private Dictionary<string, object> ReadCollectionFile()
        {
            if (collectionPath == null) return memoryCollection ?? EmptyCollection();
            if (!File.Exists(collectionPath)) return EmptyCollection();
            try
            {
                Dictionary<string, object> value = serializer.DeserializeObject(File.ReadAllText(collectionPath, Encoding.UTF8)) as Dictionary<string, object>;
                return value != null && GetDictionary(value, "cars") != null ? value : EmptyCollection();
            }
            catch
            {
                return EmptyCollection();
            }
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
            return value != null && value.TryGetValue(key, out item) && item != null ? Convert.ToString(item, CultureInfo.InvariantCulture) : null;
        }

        private static int GetInteger(Dictionary<string, object> value, string key, int fallback)
        {
            int result;
            string text = GetString(value, key);
            return int.TryParse(text, out result) ? result : fallback;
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
        }
    }

    internal sealed class TrayContext : ApplicationContext
    {
        private readonly StaticSiteServer server;
        private readonly NotifyIcon trayIcon;
        private readonly ServerStatusForm statusForm;
        private readonly string localUrl;
        private readonly string lanUrl;

        public TrayContext(StaticSiteServer siteServer, LauncherSettings settings)
        {
            server = siteServer;
            localUrl = string.Format("http://127.0.0.1:{0}/", settings.Port);
            lanUrl = settings.AllowLan ? string.Format("http://{0}:{1}/", FindLanAddress(), settings.Port) : null;

            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Items.Add("显示服务信息", null, delegate { ShowStatus(); });
            menu.Items.Add("打开网站", null, delegate { OpenBrowser(localUrl); });
            if (settings.AllowLan)
            {
                menu.Items.Add("复制局域网地址", null, delegate
                {
                    try { Clipboard.SetText(lanUrl); }
                    catch { }
                });
            }
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("退出", null, delegate { ExitLauncher(); });

            trayIcon = new NotifyIcon();
            trayIcon.Icon = SystemIcons.Application;
            trayIcon.Text = "FH6 汽车收藏";
            trayIcon.ContextMenuStrip = menu;
            trayIcon.Visible = true;
            trayIcon.DoubleClick += delegate { ShowStatus(); };

            statusForm = new ServerStatusForm(localUrl, lanUrl, OpenBrowser, ExitLauncher);
            statusForm.Show();
            statusForm.Activate();

            if (settings.OpenBrowser) OpenBrowser(localUrl);
            trayIcon.BalloonTipTitle = "FH6 汽车收藏已启动";
            trayIcon.BalloonTipText = settings.AllowLan ? "本机：" + localUrl + "\n局域网：" + lanUrl : localUrl;
            trayIcon.ShowBalloonTip(3500);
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
                return fallback == null ? "本机IP" : fallback.ToString();
            }
            catch
            {
                return "本机IP";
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

        private void ExitLauncher()
        {
            statusForm.CloseForExit();
            trayIcon.Visible = false;
            trayIcon.Dispose();
            server.Dispose();
            ExitThread();
        }
    }

    internal sealed class ServerStatusForm : Form
    {
        private bool allowClose;

        public ServerStatusForm(string localUrl, string lanUrl, Action<string> openBrowser, Action exitLauncher)
        {
            Text = "FH6 收藏服务";
            Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            BackColor = Color.FromArgb(244, 248, 247);
            ForeColor = Color.FromArgb(18, 27, 25);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(520, 326);

            Label status = new Label();
            status.Text = "●  网站服务正在运行";
            status.ForeColor = Color.FromArgb(27, 143, 75);
            status.Font = new Font(Font.FontFamily, 15F, FontStyle.Bold);
            status.Location = new Point(28, 24);
            status.AutoSize = true;

            Label hint = new Label();
            hint.Text = "同一局域网内的手机或电脑可使用下方地址访问。";
            hint.ForeColor = Color.FromArgb(88, 103, 99);
            hint.Location = new Point(30, 61);
            hint.AutoSize = true;

            Panel addressPanel = new Panel();
            addressPanel.Location = new Point(28, 92);
            addressPanel.Size = new Size(464, 150);
            addressPanel.BackColor = Color.White;
            addressPanel.BorderStyle = BorderStyle.FixedSingle;

            AddAddressRow(addressPanel, "本机地址", localUrl, 17, openBrowser, false);
            AddAddressRow(
                addressPanel,
                "局域网地址",
                lanUrl ?? "未启用局域网访问",
                82,
                openBrowser,
                lanUrl == null);

            Button openButton = CreateButton("打开网站", new Point(147, 264), new Size(108, 38), false);
            openButton.Click += delegate { openBrowser(localUrl); };

            Button hideButton = CreateButton("隐藏到托盘", new Point(265, 264), new Size(108, 38), false);
            hideButton.Click += delegate { Hide(); };

            Button exitButton = CreateButton("退出服务", new Point(383, 264), new Size(109, 38), true);
            exitButton.Click += delegate { exitLauncher(); };

            Controls.AddRange(new Control[] { status, hint, addressPanel, openButton, hideButton, exitButton });
            FormClosing += delegate(object sender, FormClosingEventArgs eventArgs)
            {
                if (allowClose) return;
                eventArgs.Cancel = true;
                Hide();
            };
        }

        private void AddAddressRow(Panel panel, string labelText, string address, int top, Action<string> openBrowser, bool disabled)
        {
            Label label = new Label();
            label.Text = labelText;
            label.Font = new Font(Font.FontFamily, 9F, FontStyle.Bold);
            label.Location = new Point(16, top);
            label.AutoSize = true;

            TextBox value = new TextBox();
            value.Text = address;
            value.ReadOnly = true;
            value.BorderStyle = BorderStyle.FixedSingle;
            value.BackColor = disabled ? Color.FromArgb(241, 243, 242) : Color.White;
            value.ForeColor = disabled ? Color.FromArgb(125, 132, 129) : Color.FromArgb(16, 50, 46);
            value.Location = new Point(16, top + 24);
            value.Size = new Size(327, 25);

            Button action = CreateButton(disabled ? "未启用" : "复制", new Point(353, top + 22), new Size(92, 29), false);
            action.Enabled = !disabled;
            action.Click += delegate
            {
                try { Clipboard.SetText(address); }
                catch { }
            };
            value.DoubleClick += delegate { if (!disabled) openBrowser(address); };
            panel.Controls.AddRange(new Control[] { label, value, action });
        }

        private static Button CreateButton(string text, Point location, Size size, bool dark)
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

    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            if (args.Length > 0 && string.Equals(args[0], "--self-test", StringComparison.OrdinalIgnoreCase))
            {
                Environment.ExitCode = RunSelfTest() ? 0 : 1;
                return;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            LauncherSettings savedSettings = LauncherSettings.Load();
            using (ConfigForm form = new ConfigForm(savedSettings))
            {
                if (form.ShowDialog() != DialogResult.OK) return;
                LauncherSettings settings = form.SelectedSettings;
                string siteRoot = FindSiteRoot();
                if (siteRoot == null)
                {
                    MessageBox.Show("启动器旁边没有找到 index.html。\n请把启动器放在 FH6carlist 项目目录中。", "无法启动", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }

                StaticSiteServer server = new StaticSiteServer(siteRoot, settings.AllowLan, settings.Port);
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

                settings.Save();
                Application.Run(new TrayContext(server, settings));
            }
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
            using (StaticSiteServer server = new StaticSiteServer(siteRoot, false, 0, true))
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
                    string payload = "{\"version\":1,\"updatedAt\":\"" + timestamp + "\",\"cars\":{\"self-test-car\":{\"owned\":true,\"customName\":\"同步测试\",\"modifiedAt\":\"" + timestamp + "\"}}}";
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
