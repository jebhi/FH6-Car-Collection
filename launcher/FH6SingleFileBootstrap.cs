using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace FH6CollectionSingleFile
{
    internal static class Program
    {
        private const string PayloadResource = "FH6.SingleFilePayload.zip";
        private const string PayloadHash = "__PAYLOAD_HASH__";
        private const string LauncherName = "FH6CollectionLauncher.exe";

        [STAThread]
        private static void Main(string[] args)
        {
            try
            {
                string siteRoot = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "FH6 Car Collection",
                    "single-file");

                using (Mutex mutex = new Mutex(false, "Local\\FH6CarCollectionSingleFileExtract"))
                {
                    if (!mutex.WaitOne(TimeSpan.FromMinutes(5)))
                    {
                        throw new IOException("等待单文件资源初始化超时。");
                    }

                    try
                    {
                        EnsurePayload(siteRoot);
                    }
                    finally
                    {
                        mutex.ReleaseMutex();
                    }
                }

                string launcherPath = Path.Combine(siteRoot, LauncherName);
                ProcessStartInfo startInfo = new ProcessStartInfo();
                startInfo.FileName = launcherPath;
                startInfo.WorkingDirectory = siteRoot;
                startInfo.UseShellExecute = false;
                startInfo.Arguments = JoinArguments(args);
                startInfo.EnvironmentVariables["FH6_COLLECTION_PATH"] = Path.Combine(
                    AppDomain.CurrentDomain.BaseDirectory,
                    "portable-collection.json");
                string outerExecutable = GetCurrentExecutablePath();
                if (!string.IsNullOrWhiteSpace(outerExecutable))
                {
                    startInfo.EnvironmentVariables["FH6_OUTER_EXE_PATH"] = outerExecutable;
                }

                Process launcher = Process.Start(startInfo);
                if (launcher == null) throw new InvalidOperationException("无法启动内置 FH6 启动器。");

                if (args.Length > 0 && string.Equals(args[0], "--self-test", StringComparison.OrdinalIgnoreCase))
                {
                    launcher.WaitForExit();
                    Environment.ExitCode = launcher.ExitCode;
                }
            }
            catch (Exception error)
            {
                MessageBox.Show(
                    "单文件启动器无法启动。\n\n" + error.Message,
                    "FH6 汽车收藏",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                Environment.ExitCode = 1;
            }
        }

        private static void EnsurePayload(string siteRoot)
        {
            string markerPath = Path.Combine(siteRoot, ".payload-version");
            if (File.Exists(Path.Combine(siteRoot, LauncherName)) &&
                File.Exists(Path.Combine(siteRoot, "index.html")) &&
                File.Exists(markerPath) &&
                string.Equals(File.ReadAllText(markerPath, Encoding.ASCII).Trim(), PayloadHash, StringComparison.OrdinalIgnoreCase))
            {
                return;
            }

            Directory.CreateDirectory(siteRoot);
            Assembly assembly = Assembly.GetExecutingAssembly();
            using (Stream payload = assembly.GetManifestResourceStream(PayloadResource))
            {
                if (payload == null) throw new InvalidDataException("EXE 中缺少网站资源包。");
                using (ZipArchive archive = new ZipArchive(payload, ZipArchiveMode.Read, false))
                {
                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        string destination = GetSafeDestination(siteRoot, entry.FullName);
                        if (string.IsNullOrEmpty(entry.Name))
                        {
                            Directory.CreateDirectory(destination);
                            continue;
                        }

                        string parent = Path.GetDirectoryName(destination);
                        if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
                        using (Stream input = entry.Open())
                        using (FileStream output = new FileStream(destination, FileMode.Create, FileAccess.Write, FileShare.None))
                        {
                            input.CopyTo(output);
                        }
                    }
                }
            }

            File.WriteAllText(markerPath, PayloadHash + Environment.NewLine, Encoding.ASCII);
        }

        private static string GetSafeDestination(string root, string entryName)
        {
            string normalizedRoot = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            string destination = Path.GetFullPath(Path.Combine(normalizedRoot, entryName.Replace('/', Path.DirectorySeparatorChar)));
            if (!destination.StartsWith(normalizedRoot, StringComparison.OrdinalIgnoreCase))
            {
                throw new InvalidDataException("资源包包含无效路径。");
            }
            return destination;
        }

        private static string JoinArguments(string[] args)
        {
            if (args == null || args.Length == 0) return "";
            string[] quoted = new string[args.Length];
            for (int index = 0; index < args.Length; index++) quoted[index] = QuoteArgument(args[index]);
            return string.Join(" ", quoted);
        }

        private static string GetCurrentExecutablePath()
        {
            try
            {
                Process process = Process.GetCurrentProcess();
                using (process)
                {
                    string path = process.MainModule == null ? null : process.MainModule.FileName;
                    return string.IsNullOrWhiteSpace(path) ? null : Path.GetFullPath(path);
                }
            }
            catch
            {
                return null;
            }
        }

        private static string QuoteArgument(string value)
        {
            if (string.IsNullOrEmpty(value)) return "\"\"";
            if (value.IndexOfAny(new[] { ' ', '\t', '\"' }) < 0) return value;
            return "\"" + value.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
        }
    }
}
